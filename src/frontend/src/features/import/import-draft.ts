import type {
  AiExtractConfidence,
  AiExtractResponse,
  DeathDate,
  ExtractedDate,
  ExtractedPerson,
  Gender,
  ImportPersonProfile,
  ParentKind,
  PartialDate,
  PrimitiveRelationship,
  TreeImportPerson,
  TreeImportRelationship,
  TreeImportRequest,
} from "@family-tree/shared-types";
import {
  DEFAULT_DEATH_CALENDAR,
  deathDateError,
  lunarToSolar,
  partialDateError,
  type DeathCalendar,
} from "@family-tree/shared-types/person";

/**
 * Bản nháp để xem lại kết quả AI đọc trước khi lưu vào gia phả (Task 22). Hàm thuần để kiểm thử.
 * Ô nhập giữ dạng chữ, chỉ đổi sang số khi kiểm tra và gửi đi.
 */

export type DateDraft = { year: string; month: string; day: string };

export type DraftPerson = {
  ref: string;
  /** Đọc từ tài liệu, hay người trong cây được chọn khi thêm quan hệ bằng tay. */
  source: "document" | "tree";
  include: boolean;
  mode: "new" | "existing";
  /** Hồ sơ có sẵn được chọn (mode "existing"). Null: chưa chọn. */
  existingPersonId: string | null;
  fullName: string;
  gender: Gender | "";
  birth: DateDraft;
  /** Tài liệu ghi ngày sinh âm lịch: đã đổi hoặc chỉ giữ năm. */
  birthNote: string | null;
  deceased: boolean;
  death: DateDraft & { calendar: DeathCalendar };
  birthPlace: string;
  hometown: string;
  burialPlace: string;
  occupation: string;
  title: string;
  extracted: ExtractedPerson | null;
};

export type DraftRelationship = {
  key: string;
  include: boolean;
  type: "PARENT_CHILD" | "SPOUSE";
  fromRef: string;
  toRef: string;
  parentKind: ParentKind;
  birthOrder: string;
  /** Null: thêm bằng tay. */
  confidence: AiExtractConfidence | null;
};

export type ImportDraft = { persons: DraftPerson[]; relationships: DraftRelationship[] };

type Edge = Pick<PrimitiveRelationship, "type" | "fromPersonId" | "toPersonId">;

const text = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));
const EMPTY_DATE: DateDraft = { year: "", month: "", day: "" };

/** Ngày sinh chỉ lưu dương lịch: ngày âm đủ thì đổi, thiếu ngày hoặc tháng thì chỉ giữ năm. */
export function birthFromExtracted(date: ExtractedDate | null): { birth: DateDraft; birthNote: string | null } {
  if (!date) return { birth: EMPTY_DATE, birthNote: null };
  if (date.calendar === "SOLAR")
    return { birth: { year: text(date.year), month: text(date.month), day: text(date.day) }, birthNote: null };
  const lunar = [date.day, date.month, date.year].filter((part) => part !== null).join("/");
  if (date.month !== null && date.day !== null) {
    const solar = lunarToSolar({ day: date.day, month: date.month, year: date.year, leap: false });
    if (solar)
      return {
        birth: { year: text(solar.year), month: text(solar.month), day: text(solar.day) },
        birthNote: `Tài liệu ghi ${lunar} âm lịch, đã đổi sang dương lịch.`,
      };
  }
  return {
    birth: { year: text(date.year), month: "", day: "" },
    birthNote: `Tài liệu ghi ${lunar} âm lịch. Ngày sinh lưu theo dương lịch nên chỉ giữ năm, bạn kiểm tra lại.`,
  };
}

export function draftFromExtraction(result: AiExtractResponse): ImportDraft {
  const persons = result.persons.map((person): DraftPerson => {
    const { birth, birthNote } = birthFromExtracted(person.birthDate);
    const death = person.deathDate;
    return {
      ref: person.ref,
      source: "document",
      include: true,
      // Có hồ sơ có thể trùng thì mặc định dùng hồ sơ đó; nhiều hồ sơ thì để người dùng chọn.
      mode: person.matches.length ? "existing" : "new",
      existingPersonId: person.matches.length === 1 ? person.matches[0]!.personId : null,
      fullName: person.fullName,
      gender: person.gender ?? "",
      birth,
      birthNote,
      deceased: Boolean(person.isDeceased || death || person.burialPlace),
      death: {
        calendar: death?.calendar ?? DEFAULT_DEATH_CALENDAR,
        year: text(death?.year),
        month: text(death?.month),
        day: text(death?.day),
      },
      birthPlace: person.birthPlace ?? "",
      hometown: person.hometown ?? "",
      burialPlace: person.burialPlace ?? "",
      occupation: person.occupation ?? "",
      title: person.title ?? "",
      extracted: person,
    };
  });
  const relationships = result.relationships.map(
    (relationship, index): DraftRelationship => ({
      key: `ai-${index}`,
      include: true,
      type: relationship.type,
      fromRef: relationship.fromRef,
      toRef: relationship.toRef,
      parentKind: relationship.parentKind ?? "BIOLOGICAL",
      birthOrder: text(relationship.birthOrder),
      confidence: relationship.confidence,
    }),
  );
  return { persons, relationships };
}

/** Người trong cây dùng để nối quan hệ thêm bằng tay. */
export function treePersonDraft(personId: string, fullName: string): DraftPerson {
  return {
    ref: `tree:${personId}`,
    source: "tree",
    include: true,
    mode: "existing",
    existingPersonId: personId,
    fullName,
    gender: "",
    birth: EMPTY_DATE,
    birthNote: null,
    deceased: false,
    death: { calendar: DEFAULT_DEATH_CALENDAR, ...EMPTY_DATE },
    birthPlace: "",
    hometown: "",
    burialPlace: "",
    occupation: "",
    title: "",
    extracted: null,
  };
}

/** Thêm quan hệ bằng tay; `ref` là người trong bản nháp hoặc `tree:{id}` cho người trong cây. */
export function addRelationship(
  draft: ImportDraft,
  relationship: Pick<DraftRelationship, "type" | "fromRef" | "toRef">,
  treeNames: ReadonlyMap<string, string>,
): ImportDraft {
  const persons = [...draft.persons];
  for (const ref of [relationship.fromRef, relationship.toRef]) {
    if (!ref.startsWith("tree:") || persons.some((person) => person.ref === ref)) continue;
    const id = ref.slice("tree:".length);
    persons.push(treePersonDraft(id, treeNames.get(id) ?? "Người trong cây"));
  }
  return {
    persons,
    relationships: [
      ...draft.relationships,
      {
        key: `manual-${Date.now()}-${draft.relationships.length}`,
        include: true,
        ...relationship,
        parentKind: "BIOLOGICAL",
        birthOrder: "",
        confidence: null,
      },
    ],
  };
}

/** Ref của người sẽ thực sự được gửi: người trong cây đã trùng với một người trong tài liệu thì dùng người đó. */
function refResolver(draft: ImportDraft) {
  const documentRefByExisting = new Map<string, string>();
  for (const person of draft.persons)
    if (person.source === "document" && person.include && person.mode === "existing" && person.existingPersonId)
      documentRefByExisting.set(person.existingPersonId, person.ref);
  return (ref: string) => {
    const person = draft.persons.find((candidate) => candidate.ref === ref);
    if (person?.source === "tree" && person.existingPersonId)
      return documentRefByExisting.get(person.existingPersonId) ?? ref;
    return ref;
  };
}

const personIdOf = (draft: ImportDraft, ref: string) => {
  const person = draft.persons.find((candidate) => candidate.ref === ref);
  return person?.mode === "existing" ? person.existingPersonId : null;
};

export type RelationshipState =
  | { kind: "ready" }
  | { kind: "unchecked" }
  /** Một trong hai người không nhập. */
  | { kind: "person-excluded"; name: string }
  /** Hai hồ sơ có sẵn đã có quan hệ này. */
  | { kind: "exists" };

const sameEdge = (edge: Edge, type: string, from: string, to: string) =>
  edge.type === type &&
  ((edge.fromPersonId === from && edge.toPersonId === to) ||
    (type === "SPOUSE" && edge.fromPersonId === to && edge.toPersonId === from));

export function relationshipState(
  draft: ImportDraft,
  relationship: DraftRelationship,
  edges: readonly Edge[],
): RelationshipState {
  for (const ref of [relationship.fromRef, relationship.toRef]) {
    const person = draft.persons.find((candidate) => candidate.ref === ref);
    if (!person || !person.include) return { kind: "person-excluded", name: person?.fullName ?? ref };
  }
  const from = personIdOf(draft, relationship.fromRef);
  const to = personIdOf(draft, relationship.toRef);
  if (from && to && edges.some((edge) => sameEdge(edge, relationship.type, from, to))) return { kind: "exists" };
  return relationship.include ? { kind: "ready" } : { kind: "unchecked" };
}

const toNumber = (value: string) => (value.trim() === "" ? null : Number(value.trim()));

function partialDate(value: DateDraft): PartialDate | null {
  const year = toNumber(value.year);
  if (year === null && !value.month.trim() && !value.day.trim()) return null;
  return { year: year as number, month: toNumber(value.month), day: toNumber(value.day) };
}

function deathDate(value: DraftPerson["death"]): DeathDate | null {
  const date = partialDate(value);
  return date ? { calendar: value.calendar, date, leap: false } : null;
}

export type DraftProblem = { ref?: string; key?: string; message: string };

/** Lỗi cần sửa trước khi lưu. Rỗng là lưu được. */
export function draftProblems(draft: ImportDraft, edges: readonly Edge[]): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const chosen = new Map<string, string>();
  for (const person of draft.persons) {
    if (person.source !== "document" || !person.include) continue;
    const name = person.fullName.trim() || person.extracted?.fullName || person.ref;
    if (person.mode === "existing") {
      if (!person.existingPersonId) {
        problems.push({ ref: person.ref, message: `${name}: chọn hồ sơ có sẵn, hoặc chọn "Tạo mới"` });
        continue;
      }
      const other = chosen.get(person.existingPersonId);
      if (other)
        problems.push({ ref: person.ref, message: `${name} và ${other} cùng chọn một hồ sơ có sẵn` });
      chosen.set(person.existingPersonId, name);
      continue;
    }
    if (!person.fullName.trim()) problems.push({ ref: person.ref, message: `${person.ref}: thiếu họ tên` });
    if (!person.gender) problems.push({ ref: person.ref, message: `${name}: chọn giới tính` });
    const birthError = partialDateError(partialDate(person.birth), "Ngày sinh");
    if (birthError) problems.push({ ref: person.ref, message: `${name}: ${birthError}` });
    if (person.deceased) {
      const deathError = deathDateError(deathDate(person.death), "Ngày mất");
      if (deathError) problems.push({ ref: person.ref, message: `${name}: ${deathError}` });
    }
  }
  for (const relationship of draft.relationships) {
    if (relationshipState(draft, relationship, edges).kind !== "ready" || relationship.type !== "PARENT_CHILD")
      continue;
    const order = relationship.birthOrder.trim();
    if (order && !(Number.isInteger(Number(order)) && Number(order) >= 1))
      problems.push({ key: relationship.key, message: "Thứ tự con phải là số nguyên từ 1" });
  }
  const counts = importCounts(draft, edges);
  if (!problems.length && !counts.created && !counts.relationships)
    problems.push({ message: "Chưa có gì mới để lưu: hãy chọn ít nhất một người tạo mới hoặc một quan hệ" });
  return problems;
}

export function importCounts(draft: ImportDraft, edges: readonly Edge[]) {
  const included = draft.persons.filter((person) => person.source === "document" && person.include);
  return {
    created: included.filter((person) => person.mode === "new").length,
    linked: included.filter((person) => person.mode === "existing").length,
    relationships: draft.relationships.filter(
      (relationship) => relationshipState(draft, relationship, edges).kind === "ready",
    ).length,
  };
}

const optionalText = (value: string) => (value.trim() ? value.trim() : undefined);

function profileOf(person: DraftPerson): ImportPersonProfile {
  const profile: ImportPersonProfile = {
    fullName: person.fullName.trim(),
    gender: person.gender as Gender,
    birthDate: partialDate(person.birth),
    isDeceased: person.deceased,
    deathDate: person.deceased ? deathDate(person.death) : null,
  };
  const fields = {
    birthPlace: person.birthPlace,
    hometown: person.hometown,
    occupation: person.occupation,
    title: person.title,
    // Nơi an táng chỉ có ở người đã mất.
    burialPlace: person.deceased ? person.burialPlace : "",
  };
  for (const [key, value] of Object.entries(fields)) {
    const clean = optionalText(value);
    if (clean) profile[key as keyof typeof fields] = clean;
  }
  return profile;
}

/** Yêu cầu gửi lên máy chủ. Gọi sau khi `draftProblems` rỗng. */
export function buildImportRequest(draft: ImportDraft, edges: readonly Edge[]): TreeImportRequest {
  const resolve = refResolver(draft);
  const relationships: TreeImportRelationship[] = draft.relationships
    .filter((relationship) => relationshipState(draft, relationship, edges).kind === "ready")
    .map((relationship) => {
      const base = { type: relationship.type, fromRef: resolve(relationship.fromRef), toRef: resolve(relationship.toRef) };
      if (relationship.type === "SPOUSE") return base;
      const order = relationship.birthOrder.trim();
      return { ...base, parentKind: relationship.parentKind, birthOrder: order ? Number(order) : null };
    })
    .filter((relationship) => relationship.fromRef !== relationship.toRef);
  const used = new Set(relationships.flatMap((relationship) => [relationship.fromRef, relationship.toRef]));
  const persons: TreeImportPerson[] = draft.persons
    .filter((person) =>
      person.source === "document" ? person.include : used.has(person.ref),
    )
    .map((person) =>
      person.mode === "existing"
        ? { ref: person.ref, existingPersonId: person.existingPersonId! }
        : { ref: person.ref, profile: profileOf(person) },
    );
  return { persons, relationships };
}
