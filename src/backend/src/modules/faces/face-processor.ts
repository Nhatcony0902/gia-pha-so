import type { PrismaClient } from "@prisma/client";
import type { DetectResult, FaceDetector } from "./face-client.js";
import { isFaceAssetInTree } from "./face-eligibility.js";
import { classifyFaces, usableFace, type FaceThresholds } from "./face-matching.js";
import { FaceStore, decisionColumns } from "./face-store.js";
import type { ImageFetcher } from "./image-fetch.js";

export type ProcessOutcome =
  /** Đã tìm mặt và ghi (có thể là 0 mặt). */
  | { result: "processed"; faces: number }
  /** Ảnh này đã có mặt trong gia phả: không xử lý lại. */
  | { result: "exists" }
  /** Ảnh không còn đủ điều kiện trong gia phả (bị xóa, ẩn, riêng tư). */
  | { result: "skipped" };

/**
 * Xử lý một ảnh trong một gia phả: tải ảnh, gọi face-service, so khớp với mặt đã xác nhận rồi
 * ghi. Không phụ thuộc Nest để lệnh seed dùng chung.
 */
export class FaceProcessor {
  readonly store: FaceStore;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly detector: FaceDetector,
    private readonly fetchImage: ImageFetcher,
    readonly thresholds: FaceThresholds,
  ) {
    this.store = new FaceStore(prisma);
  }

  /** Tải và nhận diện một ảnh (không ghi DB). Dùng cho lệnh đánh giá. */
  async detectUrl(url: string, signal?: AbortSignal): Promise<DetectResult> {
    return this.detector.detect(await this.fetchImage(url, signal), signal);
  }

  /**
   * Ai trong ảnh (ảnh người dùng gửi cho chatbot): so với mặt đã xác nhận của gia phả, như lúc tải
   * ảnh lên. Không ghi gì, embedding chỉ nằm trong bộ nhớ. Tối đa `limit` mặt lớn nhất, trái sang phải.
   */
  async identify(treeId: string, image: Buffer, limit = 5, signal?: AbortSignal) {
    const detected = await this.detector.detect(image, signal);
    const faces = detected.faces
      .filter((face) => usableFace(face, detected, this.thresholds))
      .sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h)
      .slice(0, limit)
      .sort((a, b) => a.bbox.x - b.bbox.x);
    const matches = [];
    for (const face of faces) matches.push(await this.store.matchConfirmed(treeId, detected.model, face.embedding));
    const decisions = classifyFaces(matches, this.thresholds);
    return faces.map((face, index) => ({ bbox: face.bbox, decision: decisions[index]! }));
  }

  async processAsset(assetId: string, treeId: string, signal?: AbortSignal): Promise<ProcessOutcome> {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: {
        kind: true,
        source: true,
        treeId: true,
        personId: true,
        ownerUserId: true,
        isPrivate: true,
        isVisible: true,
        url: true,
      },
    });
    if (!asset || !(await isFaceAssetInTree(this.prisma, asset, treeId))) {
      if (asset) await this.prisma.faceDetection.deleteMany({ where: { assetId, treeId } });
      return { result: "skipped" };
    }
    const existing = await this.prisma.faceDetection.count({ where: { assetId, treeId } });
    if (existing) return { result: "exists" };
    const detected = await this.detectUrl(asset.url, signal);
    const faces = detected.faces.filter((face) => usableFace(face, detected, this.thresholds));
    const matches = [];
    for (const face of faces)
      matches.push(await this.store.matchConfirmed(treeId, detected.model, face.embedding));
    const decisions = classifyFaces(matches, this.thresholds);
    const saved = await this.store.saveFaces(
      assetId,
      treeId,
      detected.model,
      faces.map((face, faceIndex) => ({
        faceIndex,
        bbox: face.bbox,
        detScore: face.score,
        embedding: face.embedding,
        decision: decisions[faceIndex]!,
      })),
    );
    return { result: "processed", faces: saved };
  }

  /**
   * So khớp lại các mặt chưa duyệt (chưa xác định hoặc đang gợi ý) của gia phả với các mẫu hiện
   * có, sau khi trưởng họ xác nhận thêm mặt. Mặt trưởng họ đã gỡ gợi ý thì giữ nguyên. `assetIds`:
   * chỉ so các mặt trong những ảnh này. Trả về số mặt đổi trạng thái.
   */
  async rematchTree(treeId: string, assetIds?: string[]) {
    const pending = await this.prisma.faceDetection.findMany({
      where: {
        treeId,
        status: { in: ["UNASSIGNED", "SUGGESTED"] },
        reviewedAt: null,
        ...(assetIds ? { assetId: { in: assetIds } } : {}),
      },
      select: { id: true, assetId: true, model: true, status: true, suggestedPersonId: true },
      orderBy: [{ assetId: "asc" }, { faceIndex: "asc" }],
    });
    if (!pending.length) return 0;
    const pendingAssets = [...new Set(pending.map((face) => face.assetId))];
    const placed = await this.prisma.faceDetection.findMany({
      where: { treeId, assetId: { in: pendingAssets }, status: "CONFIRMED" },
      select: { assetId: true, personId: true },
    });
    const embeddings = await this.store.embeddings(pending.map((face) => face.id));
    let changed = 0;
    for (const assetId of pendingAssets) {
      const faces = pending.filter((face) => face.assetId === assetId);
      const taken = new Set(
        placed.filter((row) => row.assetId === assetId && row.personId).map((row) => row.personId!),
      );
      const matches = [];
      for (const face of faces)
        matches.push(await this.store.matchConfirmed(treeId, face.model, embeddings.get(face.id)!));
      const decisions = classifyFaces(matches, this.thresholds, taken);
      for (const [index, face] of faces.entries()) {
        const next = decisionColumns(decisions[index]!);
        if (next.status === face.status && next.suggestedPersonId === face.suggestedPersonId) continue;
        // Chỉ đổi khi mặt vẫn chưa được duyệt trong lúc so khớp.
        const updated = await this.prisma.faceDetection.updateMany({
          where: { id: face.id, status: face.status, reviewedAt: null },
          data: next,
        });
        changed += updated.count;
      }
    }
    return changed;
  }
}
