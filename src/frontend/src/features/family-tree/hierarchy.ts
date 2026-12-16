import type { MarriageStatus } from "@family-tree/shared-types";
import { pairKey, type FamilyModel } from "./model";

export type PartnerGroup = {
  partnerId: string | null;
  marriageStatus: MarriageStatus | "CO_PARENT" | null;
  children: FamilyBranch[];
  weight: number;
};

export type FamilyBranch = {
  personId: string;
  depth: number;
  groups: PartnerGroup[];
  weight: number;
};

const EMPTY_PARTNER_WEIGHT = 0.6;

export function buildDescendantForest(model: FamilyModel): FamilyBranch[] {
  const { people, parentsByChild, partnersByPerson } = model;
  const isBlood = (id: string) => parentsByChild.has(id);
  const primaryScore = (id: string) => {
    const person = people.get(id);
    return (
      (isBlood(id) ? 0 : 10_000_000) +
      (person?.gender === "MALE" ? 0 : 1_000_000) +
      (person?.code ?? 0)
    );
  };
  const primaryParent = (childId: string) =>
    [...(parentsByChild.get(childId) ?? [])]
      .filter((id) => people.has(id))
      .sort((a, b) => primaryScore(a) - primaryScore(b))[0];

  const childrenOfHost = new Map<string, string[]>();
  for (const childId of parentsByChild.keys()) {
    if (!people.has(childId)) continue;
    const host = primaryParent(childId);
    if (host) childrenOfHost.set(host, [...(childrenOfHost.get(host) ?? []), childId]);
  }
  const statusOf = new Map<string, MarriageStatus | "CO_PARENT">();
  for (const union of model.unions.values())
    statusOf.set(union.key, union.relationship?.marriageStatus ?? "CO_PARENT");

  const branched = new Set<string>();
  const placed = new Set<string>();
  const build = (personId: string, depth: number): FamilyBranch => {
    branched.add(personId);
    placed.add(personId);
    const partners = (partnersByPerson.get(personId) ?? []).filter((id) => people.has(id));
    const kids = (childrenOfHost.get(personId) ?? []).filter((id) => !branched.has(id));
    const otherParent = (childId: string) =>
      (parentsByChild.get(childId) ?? []).find((id) => id !== personId) ?? null;
    const groupIds: Array<string | null> = [...partners];
    if (kids.some((childId) => !partners.includes(otherParent(childId) ?? "")))
      groupIds.push(null);
    const groups: PartnerGroup[] = groupIds.map((partnerId) => {
      if (partnerId) placed.add(partnerId);
      return {
        partnerId,
        marriageStatus: partnerId ? (statusOf.get(pairKey(personId, partnerId)) ?? null) : null,
        children: [],
        weight: 0,
      };
    });
    for (const childId of kids) {
      if (branched.has(childId)) continue;
      const other = otherParent(childId);
      const group =
        groups.find((item) => item.partnerId !== null && item.partnerId === other) ??
        groups.find((item) => item.partnerId === null)!;
      group.children.push(build(childId, depth + 1));
    }
    for (const group of groups)
      group.weight = group.children.length
        ? group.children.reduce((total, child) => total + child.weight, 0)
        : EMPTY_PARTNER_WEIGHT;
    const visibleGroups = groups.filter((group) => group.partnerId || group.children.length);
    return {
      personId,
      depth,
      groups: visibleGroups,
      weight: Math.max(
        1,
        visibleGroups.reduce((total, group) => total + group.weight, 0),
      ),
    };
  };

  const rootCandidates = [...people.keys()]
    .filter(
      (id) =>
        !isBlood(id) &&
        !(partnersByPerson.get(id) ?? []).some((partner) => isBlood(partner)),
    )
    .sort((a, b) => primaryScore(a) - primaryScore(b));
  const forest: FamilyBranch[] = [];
  for (const id of rootCandidates) if (!placed.has(id)) forest.push(build(id, 0));
  for (const id of [...people.keys()].sort((a, b) => primaryScore(a) - primaryScore(b)))
    if (isBlood(id) && !branched.has(id) && !(parentsByChild.get(id) ?? []).some((p) => people.has(p)))
      forest.push(build(id, 0));
  for (const id of [...people.keys()].sort((a, b) => primaryScore(a) - primaryScore(b)))
    if (!placed.has(id)) forest.push(build(id, 0));
  return forest;
}

export function eachBranch(forest: FamilyBranch[], visit: (branch: FamilyBranch) => void) {
  const stack = [...forest];
  while (stack.length) {
    const branch = stack.pop()!;
    visit(branch);
    for (const group of branch.groups) stack.push(...group.children);
  }
}

export function findBranch(forest: FamilyBranch[], personId: string) {
  let found: FamilyBranch | null = null;
  eachBranch(forest, (branch) => {
    if (branch.personId === personId) found = branch;
  });
  return found as FamilyBranch | null;
}

export function branchHeight(branch: FamilyBranch): number {
  let height = 0;
  for (const group of branch.groups)
    for (const child of group.children) height = Math.max(height, 1 + branchHeight(child));
  return height;
}
