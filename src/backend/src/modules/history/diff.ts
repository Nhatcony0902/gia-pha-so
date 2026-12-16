import type { TreeChangeKind } from "@family-tree/shared-types";
import { PROFILE_FIELDS, sameValue } from "../change-sets/ops.js";

export type PendingChange = {
  treeId?: string;
  kind: TreeChangeKind;
  entityType: "PERSON" | "RELATIONSHIP";
  entityId: string;
  entityLabel: string;
  personIds: string[];
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  details?: Record<string, unknown>;
};

const privacyKeyOf = (field: string) => (field === "addressLocation" ? "address" : field);

const HISTORY_FIELDS = PROFILE_FIELDS.filter((field) => field !== "avatarPublicId");

type Profile = Record<string, unknown> & { privateFields?: unknown };

const privateSet = (profile: Profile | null) =>
  new Set(Array.isArray(profile?.privateFields) ? (profile!.privateFields as string[]) : []);

export function publicProfile(profile: Profile) {
  const hidden = privateSet(profile);
  const values: Record<string, unknown> = {};
  const privateFields: string[] = [];
  for (const field of HISTORY_FIELDS) {
    const value = profile[field];
    if (hidden.has(privacyKeyOf(field))) {
      if (value !== null && value !== undefined && value !== "") privateFields.push(field);
      continue;
    }
    if (value !== null && value !== undefined && !(Array.isArray(value) && !value.length))
      values[field] = value;
  }
  return { values, privateFields };
}

export function profileDiff(before: Profile, after: Profile) {
  const hidden = new Set([...privateSet(before), ...privateSet(after)]);
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  const privateFields: string[] = [];
  for (const field of HISTORY_FIELDS) {
    if (sameValue(before[field], after[field])) continue;
    if (field !== "privateFields" && hidden.has(privacyKeyOf(field))) {
      privateFields.push(field);
      continue;
    }
    changedBefore[field] = before[field] ?? null;
    changedAfter[field] = after[field] ?? null;
  }
  if (!Object.keys(changedAfter).length && !privateFields.length) return null;
  return { before: changedBefore, after: changedAfter, privateFields };
}

export const RELATIONSHIP_HISTORY_FIELDS = [
  "type",
  "fromPersonId",
  "toPersonId",
  "parentKind",
  "birthOrder",
  "marriageStatus",
  "marriageOrder",
] as const;

type Edge = {
  typeCode: string;
  fromPersonId: string;
  toPersonId: string;
  parentKind: string | null;
  birthOrder: number | null;
  marriageStatus: string | null;
  marriageOrder: number | null;
};

export function relationshipSnapshot(edge: Edge) {
  const parentChild = edge.typeCode === "PARENT_CHILD";
  return {
    type: edge.typeCode,
    fromPersonId: edge.fromPersonId,
    toPersonId: edge.toPersonId,
    ...(parentChild
      ? { parentKind: edge.parentKind, birthOrder: edge.birthOrder }
      : { marriageStatus: edge.marriageStatus, marriageOrder: edge.marriageOrder }),
  };
}

export function relationshipDiff(before: Edge, after: Edge) {
  const a = relationshipSnapshot(before) as Record<string, unknown>;
  const b = relationshipSnapshot(after) as Record<string, unknown>;
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  for (const field of RELATIONSHIP_HISTORY_FIELDS) {
    if (sameValue(a[field], b[field])) continue;
    changedBefore[field] = a[field] ?? null;
    changedAfter[field] = b[field] ?? null;
  }
  return Object.keys(changedAfter).length ? { before: changedBefore, after: changedAfter } : null;
}

export function redactChangeValues(
  values: Record<string, unknown> | null,
  currentPrivate: ReadonlySet<string>,
  canSeePrivate: boolean,
) {
  if (!values || canSeePrivate) return { values, hidden: [] as string[] };
  const kept: Record<string, unknown> = {};
  const hidden: string[] = [];
  for (const [field, value] of Object.entries(values))
    if (field !== "privateFields" && currentPrivate.has(privacyKeyOf(field))) hidden.push(field);
    else kept[field] = value;
  return { values: kept, hidden };
}
