import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import type { PrismaService } from "../../database/prisma.service.js";
import { TreeStatusGuard } from "../tree-status.guard.js";

const statuses: Record<string, "ACTIVE" | "SUSPENDED"> = {
  active: "ACTIVE",
  locked: "SUSPENDED",
};
let lookups = 0;
const prisma = {
  familyTree: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      lookups += 1;
      return statuses[where.id] ? { status: statuses[where.id] } : null;
    },
  },
} as unknown as PrismaService;

const context = (params: Record<string, string>, type = "http") =>
  ({
    getType: () => type,
    switchToHttp: () => ({ getRequest: () => ({ params }) }),
  }) as unknown as ExecutionContext;

const guard = new TreeStatusGuard(prisma);

describe("TreeStatusGuard", () => {
  it("chặn mọi route có :treeId khi gia phả bị khóa", async () => {
    await assert.rejects(
      guard.canActivate(context({ treeId: "locked" })),
      (error) =>
        error instanceof ForbiddenException &&
        (error.getResponse() as { code: string }).code === "TREE_SUSPENDED",
    );
  });

  it("cho qua gia phả đang hoạt động và gia phả không tồn tại (service tự trả 404)", async () => {
    assert.equal(await guard.canActivate(context({ treeId: "active" })), true);
    assert.equal(await guard.canActivate(context({ treeId: "missing" })), true);
  });

  it("không truy vấn với route không có :treeId (ví dụ /admin/trees/:id)", async () => {
    lookups = 0;
    assert.equal(await guard.canActivate(context({ id: "locked" })), true);
    assert.equal(await guard.canActivate(context({})), true);
    assert.equal(lookups, 0);
  });
});
