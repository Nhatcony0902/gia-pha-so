import { ToolError } from "./family-graph.js";

export type NoAnswerReason =
  | "NO_DATA"
  | "PRIVATE"
  | "NO_PERMISSION"
  | "OUT_OF_SCOPE"
  | "INCOMPLETE";

export type ListPage<T> = {
  items: T[];
  total: number;
  returned: number;
  offset: number;
  truncated: boolean;
  nextOffset?: number;
};

export function readOffset(value: unknown) {
  if (value === undefined || value === null || value === "") return 0;
  const offset = Number(value);
  if (!Number.isFinite(offset) || offset < 0)
    throw new ToolError("offset phải là số nguyên không âm.");
  return Math.floor(offset);
}

export function paginate<T>(
  all: readonly T[],
  offsetValue: unknown,
  limit: number,
): ListPage<T> {
  const offset = readOffset(offsetValue);
  if (offset > 0 && offset >= all.length)
    throw new ToolError(
      `offset ${offset} vượt quá tổng số kết quả (${all.length}).`,
    );
  const items = all.slice(offset, offset + limit);
  const end = offset + items.length;
  const truncated = end < all.length;
  return {
    items,
    total: all.length,
    returned: items.length,
    offset,
    truncated,
    ...(truncated ? { nextOffset: end } : {}),
  };
}

export const noData = (note: string) => ({
  reason: "NO_DATA" as const satisfies NoAnswerReason,
  note,
});
