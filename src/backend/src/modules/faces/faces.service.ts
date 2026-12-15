import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  AssetFacesResponse,
  ChatPhotoRef,
  FaceAssignResponse,
  FaceGroup,
  FacePersonGroup,
  FaceReviewItem,
  FaceReviewResponse,
  LinkedPerson,
  PersonFacesResponse,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { linkedPersons, personBriefs } from "../access/person-code.js";
import { AssetsService } from "../archive/assets.service.js";
import { assetInclude, assetViews } from "../archive/asset-view.js";
import { thumbnailOf } from "../archive/asset-rules.js";
import { FaceWorkerService } from "./face-worker.service.js";
import { DEFAULT_THRESHOLDS, clusterFaces, groupSuggestion } from "./face-matching.js";
import { FaceStore } from "./face-store.js";

/** Công cụ nhận diện của một câu hỏi chatbot (ảnh đã nằm trong closure). */
export type ChatFaceTool = {
  identify(signal?: AbortSignal): Promise<
    Array<{ position: "trái" | "giữa" | "phải"; personId: string | null; confident: boolean }>
  >;
  photos(personIds: string[]): Promise<ChatPhotoRef[]>;
};

/** Số ảnh tối đa hiện cho mỗi người chatbot nhận ra. */
export const CHAT_PHOTOS_PER_PERSON = 6;

/** Số mặt chưa xác nhận tối đa mỗi lần tải: đủ cho một phiên duyệt, không tải quá nhiều. */
const PENDING_LIMIT = 400;
const PERSON_PHOTOS_LIMIT = 300;

const faceNotFound = () =>
  new NotFoundException({ code: "FACE_NOT_FOUND", message: "Không tìm thấy khuôn mặt" });
const personNotFound = () =>
  new NotFoundException({ code: "PERSON_NOT_FOUND", message: "Không tìm thấy thành viên trong gia phả" });

/** Ảnh Cloudinary: bản nhỏ hơn cho ô mặt cắt. Ảnh khác giữ nguyên. */
export function faceImageUrl(url: string) {
  return url.includes("res.cloudinary.com/") && url.includes("/image/upload/")
    ? url.replace("/image/upload/", "/image/upload/c_limit,w_1200,h_1200,q_auto,f_auto/")
    : url;
}

const faceSelect = {
  id: true,
  assetId: true,
  status: true,
  personId: true,
  suggestedPersonId: true,
  score: true,
  boxX: true,
  boxY: true,
  boxW: true,
  boxH: true,
  asset: { select: { id: true, url: true, width: true, height: true } },
} satisfies Prisma.FaceDetectionSelect;

type FaceRow = Prisma.FaceDetectionGetPayload<{ select: typeof faceSelect }>;

const boxOf = (row: { boxX: number; boxY: number; boxW: number; boxH: number }) => ({
  x: row.boxX,
  y: row.boxY,
  w: row.boxW,
  h: row.boxH,
});

const itemOf = (row: FaceRow): FaceReviewItem => ({
  id: row.id,
  box: boxOf(row),
  image: { id: row.asset.id, url: faceImageUrl(row.asset.url), width: row.asset.width, height: row.asset.height },
});

/** Người còn trong gia phả (có mã số); người đã rời gia phả thì coi như không có. */
const inTree = (names: Map<string, LinkedPerson>, personId: string | null) => {
  const person = personId ? names.get(personId) : undefined;
  return person?.code ? person : null;
};

/**
 * Xem và duyệt khuôn mặt. Mọi người xem được gia phả xem được các nhóm khuôn mặt; chỉ trưởng họ
 * xác nhận, gán, gỡ. Không mặt nào tự gắn người: gợi ý chờ trưởng họ xác nhận. Mọi truy vấn lọc theo
 * quyền xem tư liệu của kho (`listed`): ảnh hồ sơ đang ẩn và ảnh của sự kiện Riêng tư không hiện.
 */
@Injectable()
export class FacesService {
  private readonly logger = new Logger(FacesService.name);
  private readonly store: FaceStore;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AssetsService) private readonly assets: AssetsService,
    @Inject(FaceWorkerService) private readonly worker: FaceWorkerService,
  ) {
    this.store = new FaceStore(prisma);
  }

  private async ownerContext(treeId: string, userId: string) {
    const context = await this.assets.treeContext(treeId, userId);
    context.access.assertOwner();
    return context;
  }

  private get clusterThreshold() {
    return this.worker.faceProcessor?.thresholds.cluster ?? DEFAULT_THRESHOLDS.cluster;
  }

  async review(treeId: string, userId: string): Promise<FaceReviewResponse> {
    const context = await this.assets.treeContext(treeId, userId);
    const listed = { asset: context.listed };
    const [pending, placed] = await Promise.all([
      this.prisma.faceDetection.findMany({
        where: { treeId, status: { in: ["SUGGESTED", "UNASSIGNED"] }, ...listed },
        select: faceSelect,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: PENDING_LIMIT,
      }),
      this.prisma.faceDetection.findMany({
        where: { treeId, status: "CONFIRMED", personId: { not: null }, ...listed },
        select: faceSelect,
      }),
    ]);
    const names = await linkedPersons(this.prisma, treeId, [
      ...pending.map((row) => row.suggestedPersonId),
      ...placed.map((row) => row.personId),
    ]);

    // Nhóm: các mặt giống nhau, cộng các mặt cùng được gợi ý một người.
    const ids = pending.map((row) => row.id);
    const pairs = await this.store.similarPairs(treeId, ids, this.clusterThreshold);
    const firstBySuggestion = new Map<string, string>();
    for (const row of pending) {
      const person = inTree(names, row.suggestedPersonId);
      if (!person) continue;
      const first = firstBySuggestion.get(person.id);
      if (first) pairs.push([first, row.id]);
      else firstBySuggestion.set(person.id, row.id);
    }
    const byId = new Map(pending.map((row) => [row.id, row]));
    const groups: FaceGroup[] = clusterFaces(ids, pairs).map((members) => {
      const rows = members.map((id) => byId.get(id)!);
      const suggestedId = groupSuggestion(
        rows.map((row) => ({
          suggestedPersonId: inTree(names, row.suggestedPersonId)?.id ?? null,
          score: row.score,
        })),
      );
      return { id: members[0]!, faces: rows.map(itemOf), suggested: suggestedId ? names.get(suggestedId)! : null };
    });
    // Nhóm có gợi ý trước, rồi nhóm nhiều mặt trước.
    groups.sort((a, b) => Number(Boolean(b.suggested)) - Number(Boolean(a.suggested)) || b.faces.length - a.faces.length);

    // Mỗi người một nhóm: ảnh đại diện là mặt to nhất.
    const byPerson = new Map<string, FaceRow[]>();
    for (const row of placed) {
      const list = byPerson.get(row.personId!);
      if (list) list.push(row);
      else byPerson.set(row.personId!, [row]);
    }
    const people: FacePersonGroup[] = [];
    for (const [personId, rows] of byPerson) {
      const person = inTree(names, personId);
      if (!person) continue;
      const cover = [...rows].sort((a, b) => b.boxW * b.boxH - a.boxW * a.boxH)[0]!;
      people.push({ person, count: new Set(rows.map((row) => row.assetId)).size, cover: itemOf(cover) });
    }
    people.sort((a, b) => b.count - a.count || a.person.fullName.localeCompare(b.person.fullName, "vi"));

    const assetIds = [...new Set(pending.map((row) => row.assetId))];
    const assetRows = assetIds.length
      ? await this.prisma.asset.findMany({ where: { id: { in: assetIds } }, include: assetInclude(treeId) })
      : [];
    return {
      available: this.worker.enabled,
      canManage: context.access.isOwner,
      groups,
      people,
      assets: await assetViews(this.prisma, assetRows, context.viewer),
    };
  }

  /** Mặt chưa xác nhận của gia phả trong `faceIds`, ảnh còn hiện trong kho. */
  private async pendingFaces(context: Awaited<ReturnType<FacesService["ownerContext"]>>, faceIds: string[]) {
    const faces = await this.prisma.faceDetection.findMany({
      where: {
        id: { in: [...new Set(faceIds)] },
        treeId: context.access.treeId,
        status: { in: ["UNASSIGNED", "SUGGESTED"] },
        asset: context.listed,
      },
      select: { id: true, assetId: true },
    });
    if (!faces.length) throw faceNotFound();
    return faces;
  }

  /** Xác nhận một nhóm là một người. Ảnh đã có mặt của người này thì bỏ qua mặt đó. */
  async assignMany(treeId: string, userId: string, faceIds: string[], personId: string): Promise<FaceAssignResponse> {
    const context = await this.ownerContext(treeId, userId);
    if (!context.access.inTree(personId)) throw personNotFound();
    const faces = await this.pendingFaces(context, faceIds);
    const taken = new Set(
      (
        await this.prisma.faceDetection.findMany({
          where: { treeId, personId, assetId: { in: faces.map((face) => face.assetId) } },
          select: { assetId: true },
        })
      ).map((row) => row.assetId),
    );
    const now = new Date();
    let assigned = 0;
    for (const id of [...new Set(faceIds)]) {
      const face = faces.find((item) => item.id === id);
      if (!face || taken.has(face.assetId)) continue;
      const updated = await this.prisma.faceDetection.updateMany({
        where: { id: face.id, status: { in: ["UNASSIGNED", "SUGGESTED"] } },
        data: { status: "CONFIRMED", personId, suggestedPersonId: null, reviewedById: userId, reviewedAt: now },
      });
      if (updated.count) {
        assigned += 1;
        taken.add(face.assetId);
      }
    }
    // Gắn, gỡ khuôn mặt không ghi vào lịch sử phân quyền.
    this.worker.requestRematch(treeId);
    return { assigned, skipped: new Set(faceIds).size - assigned };
  }

  /** Gợi ý sai: bỏ gợi ý của cả nhóm, các mặt vẫn chờ xác nhận và không bị gợi ý lại tự động. */
  async reject(treeId: string, userId: string, faceIds: string[]) {
    const context = await this.ownerContext(treeId, userId);
    const faces = await this.pendingFaces(context, faceIds);
    await this.prisma.faceDetection.updateMany({
      where: { id: { in: faces.map((face) => face.id) } },
      data: { status: "UNASSIGNED", suggestedPersonId: null, score: null, reviewedById: userId, reviewedAt: new Date() },
    });
    return { success: true as const };
  }

  /** Bỏ qua cả nhóm (người ngoài họ, mặt không cần theo dõi): không hiện để duyệt nữa. */
  async ignore(treeId: string, userId: string, faceIds: string[]) {
    const context = await this.ownerContext(treeId, userId);
    const faces = await this.pendingFaces(context, faceIds);
    await this.prisma.faceDetection.updateMany({
      where: { id: { in: faces.map((face) => face.id) } },
      data: { status: "IGNORED", suggestedPersonId: null, score: null, reviewedById: userId, reviewedAt: new Date() },
    });
    return { success: true as const };
  }

  /**
   * Bỏ một mặt khỏi người đã xác nhận: mặt về chưa duyệt và được nhận diện lại ngay với các mẫu còn
   * lại, nên nằm trong "Chưa xác định" (có thể vẫn được gợi ý đúng người cũ).
   */
  async unassign(treeId: string, userId: string, faceId: string) {
    const context = await this.ownerContext(treeId, userId);
    const face = await this.prisma.faceDetection.findFirst({
      where: { id: faceId, treeId, status: "CONFIRMED", asset: context.listed },
      select: { id: true, personId: true, assetId: true },
    });
    if (!face) throw faceNotFound();
    await this.prisma.faceDetection.update({
      where: { id: face.id },
      data: { status: "UNASSIGNED", personId: null, suggestedPersonId: null, score: null, reviewedById: null, reviewedAt: null },
    });
    try {
      await this.worker.faceProcessor?.rematchTree(treeId, [face.assetId]);
    } catch (error) {
      // Mặt vẫn ở "Chưa xác định"; lượt so khớp nền bên dưới sẽ thử lại.
      this.logger.warn(`Không nhận diện lại được mặt ${face.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.worker.requestRematch(treeId);
    return { success: true as const };
  }

  // ── Chatbot ───────────────────────────────────────────────────────────────

  /** Công cụ nhận diện cho một câu hỏi có ảnh. Null nếu máy chủ chưa có face-service. Ảnh không được lưu. */
  chatTool(treeId: string, userId: string, image: Buffer): ChatFaceTool | null {
    const processor = this.worker.faceProcessor;
    if (!processor) return null;
    return {
      identify: async (signal) =>
        (await processor.identify(treeId, image, 5, signal)).map(({ bbox, decision }) => ({
          position: bbox.x + bbox.w / 2 < 1 / 3 ? "trái" : bbox.x + bbox.w / 2 > 2 / 3 ? "phải" : "giữa",
          personId: decision.status === "SUGGESTED" ? decision.suggestedPersonId : null,
          confident: decision.status === "SUGGESTED" && decision.confident,
        })),
      photos: (personIds) => this.chatPhotos(treeId, userId, personIds),
    };
  }

  /** Ảnh có mặt đã xác nhận của từng người, trong các ảnh người hỏi được xem. Mới trước. */
  async chatPhotos(treeId: string, userId: string, personIds: string[], perPerson = CHAT_PHOTOS_PER_PERSON) {
    if (!personIds.length) return [];
    const context = await this.assets.treeContext(treeId, userId);
    const rows = await this.prisma.faceDetection.findMany({
      where: { treeId, personId: { in: personIds }, status: "CONFIRMED", asset: context.listed },
      select: { personId: true, asset: { select: { id: true, kind: true, url: true, isPrivate: true, linkImageUrl: true } } },
      orderBy: [{ asset: { sortDate: "desc" } }, { id: "asc" }],
      take: personIds.length * 50,
    });
    const names = await linkedPersons(this.prisma, treeId, personIds);
    const result: ChatPhotoRef[] = [];
    for (const personId of personIds) {
      const name = names.get(personId)?.fullName;
      if (!name) continue;
      const seen = new Set<string>();
      for (const row of rows) {
        if (row.personId !== personId || seen.has(row.asset.id)) continue;
        seen.add(row.asset.id);
        result.push(this.photoRef(treeId, personId, name, row.asset));
        if (seen.size >= perPerson) break;
      }
    }
    return result;
  }

  private photoRef(
    treeId: string,
    personId: string,
    name: string,
    asset: { id: string; kind: string; url: string; isPrivate: boolean; linkImageUrl: string | null },
  ): ChatPhotoRef {
    return {
      assetId: asset.id,
      personId,
      name,
      url: thumbnailOf(asset) ?? asset.url,
      link: `/trees/${treeId}/persons/${personId}`,
    };
  }

  /**
   * Ảnh đã lưu trong lịch sử chat: tính lại đường dẫn và quyền xem. Ảnh đã xóa, bị ẩn hoặc mặt đã
   * gỡ khỏi người đó thì bỏ.
   */
  async resolveChatPhotos(treeId: string, userId: string, refs: Array<{ assetId: string; personId: string }>) {
    if (!refs.length) return [];
    const context = await this.assets.treeContext(treeId, userId);
    const rows = await this.prisma.faceDetection.findMany({
      where: {
        treeId,
        assetId: { in: [...new Set(refs.map((ref) => ref.assetId))] },
        personId: { in: [...new Set(refs.map((ref) => ref.personId))] },
        status: "CONFIRMED",
        asset: context.listed,
      },
      select: { personId: true, asset: { select: { id: true, kind: true, url: true, isPrivate: true, linkImageUrl: true } } },
    });
    const found = new Map(rows.map((row) => [`${row.asset.id}:${row.personId}`, row]));
    const names = await linkedPersons(this.prisma, treeId, rows.map((row) => row.personId));
    return refs.flatMap((ref) => {
      const row = found.get(`${ref.assetId}:${ref.personId}`);
      const name = names.get(ref.personId)?.fullName;
      return row && name ? [this.photoRef(treeId, ref.personId, name, row.asset)] : [];
    });
  }

  /** Mặt đã xác nhận trong một ảnh, cho người xem được ảnh. */
  async assetFaces(treeId: string, userId: string | null, assetId: string): Promise<AssetFacesResponse> {
    const context = await this.assets.treeContext(treeId, userId, true);
    await this.assets.visibleAsset(context, assetId);
    const rows = await this.prisma.faceDetection.findMany({
      where: { treeId, assetId, status: "CONFIRMED", personId: { not: null }, asset: context.listed },
      select: { id: true, personId: true, boxX: true, boxY: true, boxW: true, boxH: true },
      orderBy: { faceIndex: "asc" },
    });
    const names = await personBriefs(this.prisma, treeId, rows.map((row) => row.personId));
    return {
      faces: rows.flatMap((row) => {
        const person = names.get(row.personId!);
        return person ? [{ id: row.id, box: boxOf(row), person }] : [];
      }),
    };
  }

  /** Ảnh có mặt đã xác nhận của một người, trong các ảnh người xem được xem. */
  async personFaces(treeId: string, userId: string | null, personId: string): Promise<PersonFacesResponse> {
    const context = await this.assets.treeContext(treeId, userId, true);
    if (!context.access.inTree(personId)) throw personNotFound();
    const rows = await this.prisma.faceDetection.findMany({
      where: { treeId, personId, status: "CONFIRMED", asset: context.listed },
      select: {
        id: true,
        boxX: true,
        boxY: true,
        boxW: true,
        boxH: true,
        asset: { include: assetInclude(treeId) },
      },
      orderBy: [{ asset: { sortDate: "desc" } }, { id: "asc" }],
      take: PERSON_PHOTOS_LIMIT,
    });
    const views = await assetViews(this.prisma, rows.map((row) => row.asset), context.viewer);
    return {
      photos: rows.map((row, index) => ({ faceId: row.id, box: boxOf(row), asset: views[index]! })),
      canManage: context.access.isOwner,
    };
  }
}
