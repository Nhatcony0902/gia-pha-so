import type {
  AccountStatus,
  AdminAuditEntry,
  AdminPage,
  AdminStats,
  AdminTree,
  AdminTrendRange,
  AdminTrends,
  AdminUser,
  TreeStatus,
  TreeVisibility,
} from "@family-tree/shared-types";
import { apiGet, apiPost } from "../../lib/api/client";
import { queryString } from "./format";

export type AdminUserFilter = { q?: string; status?: AccountStatus; page: number };
export type AdminTreeFilter = {
  q?: string;
  status?: TreeStatus;
  visibility?: TreeVisibility;
  page: number;
};
export type AdminAuditFilter = {
  action?: string;
  treeId?: string;
  from?: string;
  to?: string;
  page: number;
};

/** Số dòng mỗi trang ở các bảng quản trị (Người dùng, Gia phả, Nhật ký). */
export const LIST_PAGE_SIZE = 50;

export const adminKeys = {
  all: ["admin"] as const,
  stats: () => ["admin", "stats"] as const,
  trends: (range: AdminTrendRange) => ["admin", "stats", "trends", range] as const,
  users: (filter: AdminUserFilter) => ["admin", "users", filter] as const,
  trees: (filter: AdminTreeFilter) => ["admin", "trees", filter] as const,
  audit: (filter: AdminAuditFilter) => ["admin", "audit", filter] as const,
};

export const getAdminStats = () => apiGet<AdminStats>("/admin/stats");

export const getAdminTrends = (range: AdminTrendRange) =>
  apiGet<AdminTrends>(`/admin/stats/trends${queryString({ range })}`);

export const getAdminUsers = (filter: AdminUserFilter) =>
  apiGet<AdminPage<AdminUser>>(
    `/admin/users${queryString({ ...filter, pageSize: LIST_PAGE_SIZE })}`,
  );

export const getAdminTrees = (filter: AdminTreeFilter) =>
  apiGet<AdminPage<AdminTree>>(
    `/admin/trees${queryString({ ...filter, pageSize: LIST_PAGE_SIZE })}`,
  );

export const getAdminAuditLogs = (filter: AdminAuditFilter) =>
  apiGet<AdminPage<AdminAuditEntry>>(
    `/admin/audit-logs${queryString({ ...filter, pageSize: LIST_PAGE_SIZE })}`,
  );

export type AdminUserAction = "suspend" | "restore" | "grant-admin" | "revoke-admin";
export type AdminTreeAction = "suspend" | "restore";

export const runUserAction = (userId: string, action: AdminUserAction, reason: string) =>
  apiPost<{ success: true }>(`/admin/users/${encodeURIComponent(userId)}/${action}`, { reason });

export const runTreeAction = (treeId: string, action: AdminTreeAction, reason: string) =>
  apiPost<{ success: true }>(`/admin/trees/${encodeURIComponent(treeId)}/${action}`, { reason });
