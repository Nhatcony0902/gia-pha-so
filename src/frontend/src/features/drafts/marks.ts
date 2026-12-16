import type {
  DraftChanges,
  DraftGraphResponse,
  DraftMark,
  DraftOpStatus,
  DraftPersonDetail,
  DraftPersonListResponse,
  FamilyTreeGraph,
  PersonListResponse,
  PersonSidebarDetail,
  PrimitiveRelationship,
} from "@family-tree/shared-types";

export type DraftGraphData = DraftGraphResponse;
export type DraftPersonsData = DraftPersonListResponse;
export type DraftPersonData = DraftPersonDetail;

export const isDraftId = (id: string | null | undefined) => Boolean(id?.startsWith("draft:"));

export const draftChangesOf = (data: FamilyTreeGraph | PersonListResponse | undefined | null) =>
  data && "changes" in data ? (data as DraftGraphData).changes : null;
export const draftDetailOf = (data: PersonSidebarDetail | undefined | null) =>
  data && "draftChange" in data ? (data as DraftPersonData) : null;

export const markLabel: Record<DraftMark, string> = {
  ADDED: "Mới",
  MODIFIED: "Đã sửa",
  REMOVED: "Sẽ xóa",
};

export const markTone: Record<DraftMark, { badge: string; border: string; stroke: string }> = {
  ADDED: { badge: "border-[#9fd2b0] bg-[#e5f5ea] text-[#22683d]", border: "border-[#2f8f57]", stroke: "#2f8f57" },
  MODIFIED: { badge: "border-[#ecc98a] bg-[#fff2dc] text-[#8a5a12]", border: "border-[#d08a1a]", stroke: "#d08a1a" },
  REMOVED: { badge: "border-[#e8b2aa] bg-[#fdecea] text-[#a33d32]", border: "border-[#c0392b]", stroke: "#c0392b" },
};

export type OpProblem = "CONFLICT" | "STALE";

export function problemsById(ops: readonly DraftOpStatus[]) {
  const result = new Map<string, OpProblem>();
  for (const op of ops) {
    if (!op.targetId || op.state === "OK") continue;
    const problem: OpProblem = op.state === "STALE" ? "STALE" : "CONFLICT";
    if (result.get(op.targetId) !== "STALE") result.set(op.targetId, problem);
  }
  return result;
}

const MARK_ORDER: DraftMark[] = ["REMOVED", "ADDED", "MODIFIED"];

export function edgeMark(
  kind: string | undefined,
  personIds: readonly string[],
  edges: readonly PrimitiveRelationship[],
  changes: DraftChanges,
): DraftMark | null {
  let related: PrimitiveRelationship[] = [];
  if (kind === "pair" && personIds.length === 2) {
    const [a, b] = personIds;
    related = edges.filter(
      (edge) =>
        edge.type === "SPOUSE" &&
        ((edge.fromPersonId === a && edge.toPersonId === b) ||
          (edge.fromPersonId === b && edge.toPersonId === a)),
    );
  } else if (kind === "family" && (personIds.length === 2 || personIds.length === 3)) {
    const child = personIds[personIds.length - 1]!;
    const parents = personIds.slice(0, -1);
    related = edges.filter(
      (edge) =>
        edge.type === "PARENT_CHILD" && edge.toPersonId === child && parents.includes(edge.fromPersonId),
    );
  }
  const marks = related.map((edge) => changes.relationships[edge.id]?.mark).filter(Boolean) as DraftMark[];
  return MARK_ORDER.find((mark) => marks.includes(mark)) ?? null;
}

export function opCounts(ops: readonly DraftOpStatus[]) {
  return {
    total: ops.length,
    stale: ops.filter((op) => op.state === "STALE").length,
    conflict: ops.filter((op) => op.state === "SOFT_CONFLICT").length,
  };
}
