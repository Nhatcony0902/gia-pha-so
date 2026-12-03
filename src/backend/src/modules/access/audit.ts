import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../database/prisma.service.js";

type Db = PrismaService | Prisma.TransactionClient;

/**
 * Ghi một dòng nhật ký. Không truyền giá trị của trường hồ sơ đang ẩn vào `details`.
 * `treeId` null: nhật ký cấp hệ thống (hành động của quản trị viên).
 */
export function audit(
  db: Db,
  entry: {
    treeId: string | null;
    actorId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    targetUserId?: string | null;
    details?: Prisma.InputJsonValue;
  },
) {
  return db.auditLog.create({
    data: {
      treeId: entry.treeId,
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      targetUserId: entry.targetUserId ?? null,
      ...(entry.details === undefined ? {} : { details: entry.details }),
    },
  });
}
