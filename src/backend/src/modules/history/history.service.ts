import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  TreeChangeEntry,
  TreeChangeKind,
  TreeChangeListResponse,
  TreeChangeSource,
  TreeRole,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { TreeAccessService } from "../access/tree-access.service.js";
import { normalizePrivateFields } from "../access/person-privacy.js";
import { linkedPersons } from "../access/person-code.js";
import { redactChangeValues } from "./diff.js";

const KINDS: readonly TreeChangeKind[] = [
  "PERSON_CREATED",
  "PERSON_UPDATED",
  "PERSON_DELETED",
  "RELATIONSHIP_CREATED",
  "RELATIONSHIP_UPDATED",
  "RELATIONSHIP_DELETED",
  "ACCOUNT_LINKED",
  "ACCOUNT_UNLINKED",
];
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

export type TreeChangeQuery = {
  personId?: string;
  actorId?: string;
  /** Một hoặc nhiều loại, cách nhau bởi dấu phẩy. */
  kind?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
};

const invalid = (message: string) =>
  new BadRequestException({ code: "INVALID_HISTORY_QUERY", message });

const encodeCursor = (createdAt: Date, id: string) =>
  Buffer.from(`${createdAt.toISOString()}|${id}`).toString("base64url");

function decodeCursor(cursor: string) {
  const [at, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const createdAt = new Date(at ?? "");
  if (!id || Number.isNaN(createdAt.getTime())) throw invalid("Vị trí trang không hợp lệ");
  return { createdAt, id };
}

/** Lịch sử thay đổi nội dung gia phả: mọi thành viên của gia phả xem được. */
@Injectable()
export class HistoryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
  ) {}

  async list(treeId: string, userId: string, query: TreeChangeQuery): Promise<TreeChangeListResponse> {
    const access = await this.access.load(treeId, userId);
    const kinds = query.kind
      ? query.kind.split(",").map((kind) => kind.trim()).filter(Boolean)
      : [];
    if (kinds.some((kind) => !KINDS.includes(kind as TreeChangeKind)))
      throw invalid("Loại thay đổi không hợp lệ");
    const from = query.from ? new Date(query.from) : null;
    const to = query.to ? new Date(query.to) : null;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())))
      throw invalid("Khoảng thời gian không hợp lệ");
    const limit = Math.min(Math.max(Number(query.limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;

    const where: Prisma.TreeChangeWhereInput = {
      treeId,
      ...(kinds.length ? { kind: { in: kinds } } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.personId ? { personIds: { has: query.personId } } : {}),
      ...(from || to
        ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } }
        : {}),
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: cursor.createdAt } },
              { createdAt: cursor.createdAt, id: { lt: cursor.id } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.treeChange.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);

    // Trường đang Riêng tư của những người còn trong gia phả: ẩn với người không sửa được hồ sơ.
    const personIds = [
      ...new Set(page.filter((row) => row.entityType === "PERSON").map((row) => row.entityId)),
    ].filter((id) => access.inTree(id));
    const privateByPerson = new Map(
      (
        await this.prisma.person.findMany({
          where: { id: { in: personIds } },
          select: { id: true, privateFields: true },
        })
      ).map((person) => [person.id, new Set<string>(normalizePrivateFields(person.privateFields))]),
    );

    // Mã số hồ sơ của người làm và người duyệt (tài khoản đang liên kết trong gia phả này).
    const userIds = [
      ...new Set(page.flatMap((row) => [row.actorId, row.approvedById].filter((id): id is string => Boolean(id)))),
    ];
    const links = userIds.length
      ? await this.prisma.membership.findMany({
          where: { treeId, userId: { in: userIds }, personId: { not: null } },
          select: { userId: true, personId: true },
        })
      : [];
    const linked = await linkedPersons(this.prisma, treeId, links.map((row) => row.personId));
    const codeOfUser = new Map(
      links.map((row) => [row.userId, linked.get(row.personId!)?.code ?? null]),
    );
    const codeOf = (id: string | null) => (id ? (codeOfUser.get(id) ?? null) : null);

    const entries = page.map((row): TreeChangeEntry => {
      const details = (row.details as Record<string, unknown> | null) ?? {};
      const { names, privateFields, ...rest } = details as {
        names?: Record<string, string>;
        privateFields?: string[];
      } & Record<string, unknown>;
      const currentPrivate = privateByPerson.get(row.entityId) ?? new Set<string>();
      const canSee = row.entityType !== "PERSON" || access.canEditProfile(row.entityId);
      const before = redactChangeValues(row.before as Record<string, unknown> | null, currentPrivate, canSee);
      const after = redactChangeValues(row.after as Record<string, unknown> | null, currentPrivate, canSee);
      return {
        id: row.id,
        batchId: row.batchId,
        kind: row.kind as TreeChangeKind,
        source: row.source as TreeChangeSource,
        entityType: row.entityType as TreeChangeEntry["entityType"],
        entityId: row.entityId,
        entityLabel: row.entityLabel,
        personIds: row.personIds,
        actor: {
          id: row.actorId,
          name: row.actorName,
          role: row.actorRole as TreeRole,
          code: codeOf(row.actorId),
        },
        approvedBy: row.approvedByName
          ? { id: row.approvedById, name: row.approvedByName, code: codeOf(row.approvedById) }
          : null,
        before: before.values,
        after: after.values,
        privateFields: [...new Set([...(privateFields ?? []), ...before.hidden, ...after.hidden])],
        names: names ?? {},
        details: Object.keys(rest).length ? rest : null,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
      };
    });
    const last = page.at(-1);
    return {
      entries,
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }
}
