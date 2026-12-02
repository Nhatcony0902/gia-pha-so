import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import { PrismaService } from "../database/prisma.service.js";

export const TREE_SUSPENDED_MESSAGE =
  "Gia phả này đang bị quản trị viên tạm khóa. Trưởng họ đã nhận email kèm lý do.";

export const treeSuspended = () =>
  new ForbiddenException({
    code: "TREE_SUSPENDED",
    message: TREE_SUSPENDED_MESSAGE,
  });

type TreeStatusReader = {
  familyTree: {
    findUnique(args: {
      where: { id: string };
      select: { status: true };
    }): Promise<{ status: "ACTIVE" | "SUSPENDED" } | null>;
  };
};

/** Ném TREE_SUSPENDED nếu gia phả đang bị khóa. Gia phả không có thì để service trả 404 như cũ. */
export async function assertTreeActive(db: TreeStatusReader, treeId: string) {
  const tree = await db.familyTree.findUnique({
    where: { id: treeId },
    select: { status: true },
  });
  if (tree?.status === "SUSPENDED") throw treeSuspended();
}

/**
 * Guard toàn cục: mọi route có tham số `:treeId` (API của gia phả `/trees/:treeId/...` và trang công
 * khai `/public/trees/:treeId`) bị chặn khi gia phả đang bị khóa, kể cả với trưởng họ.
 * Một điểm chặn duy nhất để không sót endpoint. Route quản trị dùng tham số `:id` nên không bị chặn.
 */
@Injectable()
export class TreeStatusGuard implements CanActivate {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    if (context.getType() !== "http") return true;
    const request = context.switchToHttp().getRequest<Request>();
    const treeId = request.params?.treeId;
    if (typeof treeId !== "string" || !treeId) return true;
    await assertTreeActive(this.prisma, treeId);
    return true;
  }
}
