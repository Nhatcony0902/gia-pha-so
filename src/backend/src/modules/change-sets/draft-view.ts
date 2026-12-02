import type {
  PartialDate,
  PartnerFamily,
  PersonListItem,
  PersonNode,
  PersonParent,
  PrimitiveRelationship,
  RelatedPerson,
} from "@family-tree/shared-types";
import { normalizePrivateFields } from "../access/person-privacy.js";
import { TreeAccess } from "../access/tree-access.service.js";
import { TreeGraph } from "../access/tree-graph.js";
import type { EdgeShape } from "./ops.js";
import type { OverlayPerson, OverlayResult } from "./overlay.js";

/**
 * Đổi cây đã chồng bản nháp sang các kiểu API (nút cây, dòng danh sách, quan hệ), ẩn trường
 * Riêng tư như khi đọc cây thật. Hàm thuần.
 */

/** Trường hồ sơ (dạng API) thuộc từng khóa Riêng tư. */
const PRIVATE_SHAPE_FIELDS: Record<string, readonly string[]> = {
  birthDate: ["birthDate"],
  birthPlace: ["birthPlace"],
  hometown: ["hometown"],
  title: ["title"],
  occupation: ["occupation"],
  deathDate: ["deathDate"],
  deathPlace: ["deathPlace"],
  burialPlace: ["burialPlace"],
  phone: ["phone"],
  address: ["address", "addressLocation"],
  biography: ["biography"],
  notes: ["notes"],
};

/** Hồ sơ đã bỏ giá trị các trường Riêng tư (trừ khi người xem được thấy). */
export function visibleProfile(person: OverlayPerson, canSee: boolean): OverlayPerson {
  if (canSee) return person;
  const copy: Record<string, unknown> = { ...person };
  for (const key of normalizePrivateFields(person.privateFields as string[]))
    for (const field of PRIVATE_SHAPE_FIELDS[key] ?? []) copy[field] = null;
  return copy as OverlayPerson;
}

const text = (value: unknown) => (typeof value === "string" ? value : null);

export function toNode(person: OverlayPerson): PersonNode {
  return {
    id: person.id,
    code: person.code ?? 0,
    fullName: String(person.fullName),
    preferredName: text(person.preferredName),
    gender: person.gender as PersonNode["gender"],
    avatarUrl: text(person.avatarUrl),
    birthDate: (person.birthDate as PartialDate | null) ?? null,
    deathDate: (person.deathDate as PersonNode["deathDate"]) ?? null,
    isDeceased: Boolean(person.isDeceased),
  };
}

export function toListItem(person: OverlayPerson): PersonListItem {
  return {
    ...toNode(person),
    birthPlace: text(person.birthPlace),
    deathPlace: text(person.deathPlace),
    hometown: text(person.hometown),
    occupation: text(person.occupation),
    phone: text(person.phone),
    email: text(person.email),
    title: text(person.title),
    address: text(person.address),
    burialPlace: text(person.burialPlace),
  };
}

export function toRelated(person: OverlayPerson): RelatedPerson {
  const node = toNode(person);
  return {
    id: node.id,
    fullName: node.fullName,
    preferredName: node.preferredName,
    gender: node.gender,
    avatarUrl: node.avatarUrl,
    isDeceased: node.isDeceased,
    birthDate: node.birthDate,
  };
}

export function toEdge(edge: EdgeShape): PrimitiveRelationship {
  return {
    id: edge.id,
    type: edge.type,
    fromPersonId: edge.fromPersonId,
    toPersonId: edge.toPersonId,
    parentKind: edge.parentKind,
    birthOrder: edge.birthOrder,
    marriageStatus: edge.marriageStatus,
    marriageOrder: edge.marriageOrder,
  };
}

/** Cây trong bộ nhớ sau khi áp bản nháp (không gồm người, quan hệ sẽ xóa). */
export const overlayGraph = (overlay: Pick<OverlayResult, "persons" | "edges">) =>
  new TreeGraph(
    overlay.persons.keys(),
    [...overlay.edges.values()].map((edge) => ({
      typeCode: edge.type,
      fromPersonId: edge.fromPersonId,
      toPersonId: edge.toPersonId,
    })),
  );

/** Quyền của người xem tính trên cây đã chồng bản nháp (thêm con cho người mới được). */
export const overlayAccess = (access: TreeAccess, overlay: Pick<OverlayResult, "persons" | "edges">) =>
  new TreeAccess(access.membership, overlayGraph(overlay), access.grants, access.mapped, access.mappedHere);

/**
 * Bố mẹ và các gia đình (vợ/chồng hoặc người có con chung, kèm các con) của một người trên cây
 * đã chồng bản nháp, như trang hồ sơ của cây thật.
 */
export function familiesOf(
  personId: string,
  persons: Map<string, OverlayPerson>,
  edges: Iterable<EdgeShape>,
  related: (person: OverlayPerson) => RelatedPerson,
): { parents: PersonParent[]; partnerFamilies: PartnerFamily[] } {
  const all = [...edges];
  const personOf = (id: string) => persons.get(id);
  const parents = all
    .filter((edge) => edge.type === "PARENT_CHILD" && edge.toPersonId === personId)
    .flatMap((edge) => {
      const parent = personOf(edge.fromPersonId);
      return parent ? [{ person: related(parent), parentKind: edge.parentKind ?? "BIOLOGICAL" }] : [];
    });
  const spouses = all
    .filter(
      (edge) => edge.type === "SPOUSE" && (edge.fromPersonId === personId || edge.toPersonId === personId),
    )
    .sort((a, b) => (a.marriageOrder ?? 99) - (b.marriageOrder ?? 99));
  const families = new Map<string, PartnerFamily>();
  for (const edge of spouses) {
    const partnerId = edge.fromPersonId === personId ? edge.toPersonId : edge.fromPersonId;
    const partner = personOf(partnerId);
    if (partner)
      families.set(partnerId, {
        partner: related(partner),
        relationshipStatus: edge.marriageStatus,
        children: [],
      });
  }
  const childEdges = all
    .filter((edge) => edge.type === "PARENT_CHILD" && edge.fromPersonId === personId)
    .sort((a, b) => (a.birthOrder ?? 99) - (b.birthOrder ?? 99));
  for (const edge of childEdges) {
    const child = personOf(edge.toPersonId);
    if (!child) continue;
    const coParents = all.filter(
      (other) =>
        other.type === "PARENT_CHILD" &&
        other.toPersonId === edge.toPersonId &&
        other.fromPersonId !== personId,
    );
    if (!coParents.length) {
      const family = families.get("single") ?? { partner: null, relationshipStatus: null, children: [] };
      family.children.push(related(child));
      families.set("single", family);
      continue;
    }
    for (const coParent of coParents) {
      const partner = personOf(coParent.fromPersonId);
      if (!partner) continue;
      const family = families.get(coParent.fromPersonId) ?? {
        partner: related(partner),
        relationshipStatus: "CO_PARENT" as const,
        children: [],
      };
      if (!family.children.some((existing) => existing.id === child.id)) family.children.push(related(child));
      families.set(coParent.fromPersonId, family);
    }
  }
  return { parents, partnerFamilies: [...families.values()] };
}
