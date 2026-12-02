import { BadRequestException } from "@nestjs/common";
import type {
  ImportPersonProfile,
  TreeImportRelationship,
} from "@family-tree/shared-types";
import { assertProfileWrite } from "../profile/profile-data.js";
import { forbidden, TreeAccess } from "../access/tree-access.service.js";
import { TreeGraph } from "../access/tree-graph.js";

/**
 * Kế hoạch lưu một lần nhập người (Task 22), hàm thuần để kiểm thử: kiểm tra yêu cầu, bỏ quan hệ
 * đã có, và xếp thứ tự ghi sao cho mỗi bước là một thao tác đơn lẻ được phép (như "Thêm thành viên"
 * gắn vào một người thân, hay "Thêm quan hệ") trên cây lúc đó. Người không phải trưởng họ vì vậy
 * chỉ thêm được người nối vào nhánh mình quản lý, kể cả qua người mới khác trong cùng lần nhập.
 */

export const IMPORT_MAX_PERSONS = 100;
export const IMPORT_MAX_RELATIONSHIPS = 300;
const REF_MAX_LENGTH = 40;

export type ImportStep =
  | { kind: "person"; ref: string }
  | { kind: "relationship"; index: number };

export type ImportPlan = {
  steps: ImportStep[];
  /** ref -> id hồ sơ có sẵn. */
  existing: Map<string, string>;
  /** ref -> hồ sơ tạo mới (chỉ các trường được phép), theo thứ tự trong yêu cầu. */
  profiles: Map<string, ImportPersonProfile>;
  relationships: NormalizedImportRelationship[];
  /** Chỉ số các quan hệ bỏ qua vì đã có trong cây hoặc gửi trùng. */
  skipped: number[];
  /** Thứ tự con của từng người con (ref), lấy từ quan hệ có ghi số. */
  childOrder: Map<string, number>;
  nameOf: (ref: string) => string;
};

export type NormalizedImportRelationship = Required<TreeImportRelationship>;

const invalid = (message: string) =>
  new BadRequestException({ code: "IMPORT_INVALID", message });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const optionalOrder = (value: unknown, label: string) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 999)
    throw invalid(`${label} phải là số nguyên từ 1`);
  return value;
};

const PROFILE_TEXT_FIELDS = ["birthPlace", "hometown", "burialPlace", "occupation", "title"] as const;

function pickProfile(value: unknown, label: string): ImportPersonProfile {
  if (!isRecord(value)) throw invalid(`${label}: thiếu thông tin hồ sơ`);
  const profile: ImportPersonProfile = {
    fullName: typeof value.fullName === "string" ? value.fullName.trim() : "",
    gender: value.gender as ImportPersonProfile["gender"],
    birthDate: (value.birthDate ?? null) as ImportPersonProfile["birthDate"],
    isDeceased: value.isDeceased === true,
    deathDate: (value.deathDate ?? null) as ImportPersonProfile["deathDate"],
  };
  for (const key of PROFILE_TEXT_FIELDS) {
    const text = value[key];
    if (text === undefined || text === null) continue;
    if (typeof text !== "string") throw invalid(`${label}: ${key} không hợp lệ`);
    if (text.trim()) profile[key] = text.trim().slice(0, 500);
  }
  if (profile.fullName.length > 200) throw invalid(`${label}: họ tên quá dài`);
  try {
    assertProfileWrite(profile, null);
  } catch (error) {
    if (error instanceof BadRequestException) {
      const body = error.getResponse() as { code?: string; message?: string };
      throw new BadRequestException({ ...body, message: `${label}: ${body.message ?? "hồ sơ không hợp lệ"}` });
    }
    throw error;
  }
  return profile;
}

const edgeKey = (type: string, from: string, to: string) =>
  type === "SPOUSE" ? `SPOUSE:${[from, to].sort().join("|")}` : `${type}:${from}|${to}`;

/**
 * @param existingNames họ tên của các hồ sơ có sẵn được chọn (để báo lỗi dễ hiểu).
 */
export function planImport(
  access: TreeAccess,
  body: unknown,
  existingNames: ReadonlyMap<string, string>,
): ImportPlan {
  if (!isRecord(body) || !Array.isArray(body.persons) || !Array.isArray(body.relationships))
    throw invalid("Yêu cầu nhập không hợp lệ");
  if (!body.persons.length) throw invalid("Chưa có người nào để lưu");
  if (body.persons.length > IMPORT_MAX_PERSONS)
    throw invalid(`Mỗi lần lưu tối đa ${IMPORT_MAX_PERSONS} người. Bạn chia thành nhiều lần nhé`);
  if (body.relationships.length > IMPORT_MAX_RELATIONSHIPS)
    throw invalid(`Mỗi lần lưu tối đa ${IMPORT_MAX_RELATIONSHIPS} quan hệ`);

  const existing = new Map<string, string>();
  const profiles = new Map<string, ImportPersonProfile>();
  const refs = new Set<string>();
  const usedExisting = new Set<string>();
  for (const [index, raw] of body.persons.entries()) {
    const at = `Người thứ ${index + 1}`;
    if (!isRecord(raw) || typeof raw.ref !== "string" || !raw.ref.trim() || raw.ref.length > REF_MAX_LENGTH)
      throw invalid(`${at}: thiếu mã tạm (ref)`);
    const ref = raw.ref;
    if (refs.has(ref)) throw invalid(`${at}: mã tạm "${ref}" bị trùng`);
    refs.add(ref);
    const hasExisting = raw.existingPersonId !== undefined && raw.existingPersonId !== null;
    const hasProfile = raw.profile !== undefined && raw.profile !== null;
    if (hasExisting === hasProfile)
      throw invalid(`${at}: chọn tạo mới hoặc dùng một hồ sơ có sẵn`);
    if (hasExisting) {
      const id = raw.existingPersonId;
      if (typeof id !== "string" || !access.inTree(id))
        throw invalid(`${at}: hồ sơ có sẵn không thuộc gia phả này`);
      if (usedExisting.has(id))
        throw invalid(`Hồ sơ ${existingNames.get(id) ?? id} được chọn cho hai người. Mỗi hồ sơ có sẵn chỉ dùng một lần`);
      usedExisting.add(id);
      existing.set(ref, id);
    } else {
      const label = isRecord(raw.profile) && typeof raw.profile.fullName === "string" && raw.profile.fullName.trim()
        ? raw.profile.fullName.trim()
        : at;
      profiles.set(ref, pickProfile(raw.profile, label));
    }
  }

  const nameOf = (ref: string) => {
    const id = existing.get(ref);
    return id ? (existingNames.get(id) ?? "hồ sơ có sẵn") : (profiles.get(ref)?.fullName ?? ref);
  };
  const idOf = (ref: string) => existing.get(ref) ?? `import:${ref}`;

  const relationships: NormalizedImportRelationship[] = [];
  for (const [index, raw] of body.relationships.entries()) {
    const at = `Quan hệ thứ ${index + 1}`;
    if (!isRecord(raw)) throw invalid(`${at} không hợp lệ`);
    const { type, fromRef, toRef } = raw;
    if (type !== "PARENT_CHILD" && type !== "SPOUSE") throw invalid(`${at}: loại quan hệ không hợp lệ`);
    if (typeof fromRef !== "string" || typeof toRef !== "string" || !refs.has(fromRef) || !refs.has(toRef))
      throw invalid(`${at}: người trong quan hệ không có trong danh sách`);
    if (fromRef === toRef) throw invalid(`${at}: không thể nối một người với chính họ`);
    const parentKind = raw.parentKind ?? null;
    if (parentKind !== null && parentKind !== "BIOLOGICAL" && parentKind !== "ADOPTIVE")
      throw invalid(`${at}: loại bố/mẹ không hợp lệ`);
    const marriageStatus = raw.marriageStatus ?? null;
    if (
      marriageStatus !== null &&
      !["UNMARRIED", "MARRIED", "SEPARATED", "DIVORCED"].includes(marriageStatus as string)
    )
      throw invalid(`${at}: trạng thái hôn nhân không hợp lệ`);
    const parentChild = type === "PARENT_CHILD";
    relationships.push({
      type,
      fromRef,
      toRef,
      parentKind: parentChild ? (parentKind as NormalizedImportRelationship["parentKind"]) ?? "BIOLOGICAL" : null,
      birthOrder: parentChild ? optionalOrder(raw.birthOrder, `${at}: thứ tự con`) : null,
      marriageStatus: parentChild ? null : (marriageStatus as NormalizedImportRelationship["marriageStatus"]) ?? "MARRIED",
      marriageOrder: parentChild ? null : optionalOrder(raw.marriageOrder, `${at}: lần kết hôn`),
    });
  }

  // Quan hệ đã có trong cây (giữa hai hồ sơ có sẵn) hoặc gửi trùng thì bỏ qua, không báo lỗi.
  const seen = new Set(
    access.graph.relationships.map((edge) => edgeKey(edge.typeCode, edge.fromPersonId, edge.toPersonId)),
  );
  const skipped: number[] = [];
  const pending: number[] = [];
  const childOrder = new Map<string, number>();
  for (const [index, relationship] of relationships.entries()) {
    const key = edgeKey(relationship.type, idOf(relationship.fromRef), idOf(relationship.toRef));
    if (seen.has(key)) {
      skipped.push(index);
      continue;
    }
    seen.add(key);
    pending.push(index);
    if (relationship.birthOrder === null) continue;
    const known = childOrder.get(relationship.toRef);
    if (known !== undefined && known !== relationship.birthOrder)
      throw invalid(
        `Thứ tự con của ${nameOf(relationship.toRef)} khác nhau giữa các quan hệ (${known} và ${relationship.birthOrder})`,
      );
    childOrder.set(relationship.toRef, relationship.birthOrder);
  }
  if (!profiles.size && !pending.length)
    throw invalid("Không có gì mới để lưu: mọi người và quan hệ đã có trong cây");

  // Mô phỏng từng bước trên cây trong bộ nhớ để xét quyền như khi làm tay từng thao tác.
  const steps: ImportStep[] = [];
  const placed = new Set(existing.keys());
  let personIds = [...access.graph.personIds];
  let edges = [...access.graph.relationships];
  let current = access;
  const rebuild = () => {
    current = new TreeAccess(
      access.membership,
      new TreeGraph(personIds, edges),
      access.grants,
      access.mapped,
      access.mappedHere,
    );
  };
  const place = (ref: string) => {
    placed.add(ref);
    personIds.push(idOf(ref));
    steps.push({ kind: "person", ref });
  };
  const link = (index: number) => {
    const relationship = relationships[index]!;
    edges.push({
      typeCode: relationship.type,
      fromPersonId: idOf(relationship.fromRef),
      toPersonId: idOf(relationship.toRef),
    });
    steps.push({ kind: "relationship", index });
  };
  // Trưởng họ thêm được người đứng riêng: tạo mọi người trước rồi nối quan hệ.
  if (access.isOwner) {
    for (const ref of profiles.keys()) place(ref);
    rebuild();
  }
  /** Nối hai người đã có trên cây: như "Thêm quan hệ". */
  const canLink = (relationship: NormalizedImportRelationship) =>
    relationship.type === "PARENT_CHILD"
      ? current.canEditParentsOf(idOf(relationship.toRef))
      : current.canEditAround(idOf(relationship.fromRef)) || current.canEditAround(idOf(relationship.toRef));
  /** Thêm người mới gắn vào một người trên cây: như "Thêm thành viên" (con, vợ/chồng, bố/mẹ của). */
  const canAttach = (relationship: NormalizedImportRelationship, anchorRef: string) => {
    const anchor = idOf(anchorRef);
    const newIsParent = relationship.type === "PARENT_CHILD" && relationship.toRef === anchorRef;
    return newIsParent ? current.canEditParentsOf(anchor) : current.canAddRelativesTo(anchor);
  };

  let remaining = pending;
  let progress = true;
  while (progress && remaining.length) {
    progress = false;
    const next: number[] = [];
    for (const index of remaining) {
      const relationship = relationships[index]!;
      const fromPlaced = placed.has(relationship.fromRef);
      const toPlaced = placed.has(relationship.toRef);
      if (fromPlaced && toPlaced && canLink(relationship)) {
        link(index);
      } else if (fromPlaced !== toPlaced) {
        const anchorRef = fromPlaced ? relationship.fromRef : relationship.toRef;
        const newRef = fromPlaced ? relationship.toRef : relationship.fromRef;
        if (!canAttach(relationship, anchorRef)) {
          next.push(index);
          continue;
        }
        place(newRef);
        link(index);
      } else {
        next.push(index);
        continue;
      }
      rebuild();
      progress = true;
    }
    remaining = next;
  }

  const unplaced = [...profiles.keys()].filter((ref) => !placed.has(ref));
  if (unplaced.length)
    throw forbidden(
      "IMPORT_PERSON_UNATTACHED",
      `${unplaced.map(nameOf).join(", ")}: chưa nối được vào nhánh bạn quản lý. Hãy thêm quan hệ với một người trong nhánh của bạn (con, vợ/chồng hoặc bố/mẹ của người đó)`,
    );
  if (remaining.length) {
    const relationship = relationships[remaining[0]!]!;
    throw forbidden(
      "TREE_STRUCTURE_FORBIDDEN",
      `Bạn không có quyền thêm quan hệ giữa ${nameOf(relationship.fromRef)} và ${nameOf(relationship.toRef)}: phần này nằm ngoài nhánh bạn quản lý`,
    );
  }

  return { steps, existing, profiles, relationships, skipped, childOrder, nameOf };
}
