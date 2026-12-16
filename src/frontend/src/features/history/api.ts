import type { TreeChangeListResponse } from "@family-tree/shared-types";
import { apiGet } from "../../lib/api/client";

export type TreeChangeFilter = {
  personId?: string;
  actorId?: string;
  kind?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
};

export const getTreeChanges = (treeId: string, filter: TreeChangeFilter = {}) => {
  const params = new URLSearchParams(
    Object.entries(filter)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();
  return apiGet<TreeChangeListResponse>(
    `/trees/${treeId}/changes${params ? `?${params}` : ""}`,
  );
};
