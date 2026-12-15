import type { FamilyTreeSummary, GeoPoint } from "@family-tree/shared-types";
import type { TreeRole, TreeStatus, TreeVisibility } from "@prisma/client";

/** Kèm số người, người tạo và Membership của chính user, dùng cho `treeSummary`. */
export const summaryInclude = (userId: string) => ({
  _count: { select: { persons: true } },
  createdBy: { select: { id: true, name: true } },
  memberships: {
    where: { userId },
    select: {
      role: true,
      personId: true,
      canCreateEvent: true,
      canContributeArchive: true,
      canExport: true,
      _count: { select: { grants: true } },
    },
  },
});

/** Vị trí dòng họ trên bản đồ; DB bảo đảm có cả hai tọa độ hoặc không có cái nào. */
export const treeLocation = (tree: {
  latitude: number | null;
  longitude: number | null;
}): GeoPoint | null =>
  tree.latitude == null || tree.longitude == null
    ? null
    : { latitude: tree.latitude, longitude: tree.longitude };

/** `publicView`: người xem là người ngoài đang xem gia phả công khai (tree.memberships rỗng). */
export function treeSummary(tree: {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  originPlace: string | null;
  latitude: number | null;
  longitude: number | null;
  visibility: TreeVisibility;
  status: TreeStatus;
  updatedAt: Date;
  _count: { persons: number };
  createdBy: { id: string; name: string };
  memberships: {
    role: TreeRole;
    personId: string | null;
    canCreateEvent: boolean;
    canContributeArchive: boolean;
    canExport: boolean;
    _count: { grants: number };
  }[];
}, publicView = false): FamilyTreeSummary {
  const membership = tree.memberships[0];
  const isOwner = membership?.role === "OWNER";
  return {
    id: tree.id,
    name: tree.name,
    description: tree.description,
    coverUrl: tree.coverUrl,
    originPlace: tree.originPlace,
    location: treeLocation(tree),
    personCount: tree._count.persons,
    updatedAt: tree.updatedAt.toISOString(),
    createdBy: { id: tree.createdBy.id, name: tree.createdBy.name },
    myRole: membership?.role ?? "GUEST",
    visibility: tree.visibility,
    myPersonId: membership?.personId ?? null,
    canCreateEvent: isOwner || Boolean(membership?.canCreateEvent),
    canContributeArchive: isOwner || Boolean(membership?.canContributeArchive),
    canExport: isOwner || Boolean(membership?.canExport),
    canDelegate: isOwner || (membership?._count.grants ?? 0) > 0,
    isSuspended: tree.status === "SUSPENDED",
    publicView,
  };
}
