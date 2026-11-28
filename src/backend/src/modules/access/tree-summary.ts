import type { FamilyTreeSummary } from "@family-tree/shared-types";
import type { TreeRole, TreeVisibility } from "@prisma/client";

/** Kèm số người và Membership của chính user, dùng cho `treeSummary`. */
export const summaryInclude = (userId: string) => ({
  _count: { select: { persons: true } },
  memberships: {
    where: { userId },
    select: {
      role: true,
      personId: true,
      canCreateEvent: true,
      canContributeArchive: true,
      _count: { select: { grants: true } },
    },
  },
});

export function treeSummary(tree: {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  originPlace: string | null;
  visibility: TreeVisibility;
  updatedAt: Date;
  _count: { persons: number };
  memberships: {
    role: TreeRole;
    personId: string | null;
    canCreateEvent: boolean;
    canContributeArchive: boolean;
    _count: { grants: number };
  }[];
}): FamilyTreeSummary {
  const membership = tree.memberships[0];
  const isOwner = membership?.role === "OWNER";
  return {
    id: tree.id,
    name: tree.name,
    description: tree.description,
    coverUrl: tree.coverUrl,
    originPlace: tree.originPlace,
    personCount: tree._count.persons,
    updatedAt: tree.updatedAt.toISOString(),
    myRole: membership?.role ?? "GUEST",
    visibility: tree.visibility,
    myPersonId: membership?.personId ?? null,
    canCreateEvent: isOwner || Boolean(membership?.canCreateEvent),
    canContributeArchive: isOwner || Boolean(membership?.canContributeArchive),
    canDelegate: isOwner || (membership?._count.grants ?? 0) > 0,
  };
}
