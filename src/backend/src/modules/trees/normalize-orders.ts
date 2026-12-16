import type { PrismaClient } from "@prisma/client";
import type { IdentifiedOrderEdge, OrderUpdate } from "@family-tree/shared-types/person";
import { audit } from "../access/audit.js";
import { planTreeOrders, writeOrderUpdates } from "./family-order.js";

export const ORDERS_NORMALIZED = "ORDERS_NORMALIZED";

export type TreeOrderReport = {
  treeId: string;
  treeName: string;
  birthOrderFilled: number;
  birthOrderMoved: number;
  marriageOrderFilled: number;
  marriageOrderMoved: number;
  changed: number;
};

function summarize(
  tree: { id: string; name: string },
  edges: IdentifiedOrderEdge[],
  updates: OrderUpdate[],
): TreeOrderReport {
  const byId = new Map(edges.map((edge) => [edge.id, edge]));
  const count = (field: OrderUpdate["field"], filled: boolean) =>
    updates.filter((update) => update.field === field && (byId.get(update.id)?.[field] == null) === filled).length;
  return {
    treeId: tree.id,
    treeName: tree.name,
    birthOrderFilled: count("birthOrder", true),
    birthOrderMoved: count("birthOrder", false),
    marriageOrderFilled: count("marriageOrder", true),
    marriageOrderMoved: count("marriageOrder", false),
    changed: updates.length,
  };
}

export async function normalizeAllTreeOrders(
  prisma: PrismaClient,
  options: { apply: boolean; treeIds?: string[]; audit?: boolean },
): Promise<TreeOrderReport[]> {
  const trees = await prisma.familyTree.findMany({
    where: options.treeIds ? { id: { in: options.treeIds } } : {},
    select: { id: true, name: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const reports: TreeOrderReport[] = [];
  for (const tree of trees) {
    if (!options.apply) {
      const { edges, updates } = await planTreeOrders(prisma, tree.id);
      reports.push(summarize(tree, edges, updates));
      continue;
    }
    reports.push(
      await prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "FamilyTree" WHERE "id" = ${tree.id} FOR UPDATE`;
          const { edges, updates } = await planTreeOrders(tx, tree.id);
          await writeOrderUpdates(tx, updates);
          const report = summarize(tree, edges, updates);
          if (report.changed && options.audit !== false)
            await audit(tx, {
              treeId: tree.id,
              actorId: null,
              action: ORDERS_NORMALIZED,
              entityType: "TREE",
              entityId: tree.id,
              details: {
                birthOrderFilled: report.birthOrderFilled,
                birthOrderMoved: report.birthOrderMoved,
                marriageOrderFilled: report.marriageOrderFilled,
                marriageOrderMoved: report.marriageOrderMoved,
              },
            });
          return report;
        },
        { maxWait: 10_000, timeout: 60_000 },
      ),
    );
  }
  return reports;
}
