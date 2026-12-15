import { BadRequestException, ConflictException } from "@nestjs/common";
import type {
  DeletionMode,
  DraftChanges,
  DraftFieldConflict,
  DraftItemChange,
  DraftOpStatus,
} from "@family-tree/shared-types";
import { placeInBirthSequence, placeInMarriageSequence } from "@family-tree/shared-types/person";
import { TreeGraph } from "../access/tree-graph.js";
import { DEFAULT_PRIVATE_FIELDS } from "../access/person-privacy.js";
import {
  draftId,
  edgeKey,
  isDraftId,
  normalizeProfileChanges,
  normalizeRelationshipChanges,
  PROFILE_FIELDS,
  personEdgeId,
  refOfDraftId,
  RELATIONSHIP_ATTRIBUTES,
  sameValue,
  withoutOps,
  type DraftOp,
  type DraftOpBody,
  type DraftPersonInput,
  type DraftRelationshipInput,
  type EdgeShape,
  type ProfileChanges,
  type ProfileShape,
  type RelationshipChanges,
} from "./ops.js";

/**
 * Bản nháp chồng lên cây, hàm thuần: áp từng thao tác lên bản sao của cây hiện tại, đánh dấu
 * người và quan hệ Mới / Đã sửa / Sẽ xóa, và xét từng thao tác còn áp dụng được không.
 *
 * Ở đây chỉ phát hiện những gì nhìn được từ dữ liệu cây: người hay quan hệ đã mất, quan hệ đã có,
 * kết quả xóa đã khác, người khác đã đổi cùng trường. Quyền và quy tắc gia phả do bước chạy thử
 * trong giao dịch kiểm tra (truyền vào qua `stale`).
 */

export type OverlayPerson = ProfileShape & { id: string; code: number | null };

export type BaseTree = {
  persons: Map<string, OverlayPerson>;
  edges: Map<string, EdgeShape>;
  /** Người đã liên kết tài khoản ngay trong gia phả này: không xóa được. */
  mappedHere: ReadonlySet<string>;
};

export type OverlayResult = {
  /** Người và quan hệ sau khi áp bản nháp (không gồm những người, quan hệ sẽ xóa). */
  persons: Map<string, OverlayPerson>;
  edges: Map<string, EdgeShape>;
  /** Người và quan hệ đang có trong cây mà bản nháp sẽ xóa. */
  removedPersons: Map<string, OverlayPerson>;
  removedEdges: Map<string, EdgeShape>;
  changes: DraftChanges;
};

/** Lỗi phát hiện khi chạy thử (quyền, quy tắc, ràng buộc DB), theo id thao tác. */
export type ExternalStale = Map<string, { reason: string; message: string }>;

const MESSAGES: Record<string, string> = {
  PERSON_MISSING: "Người này không còn trong gia phả",
  ANCHOR_MISSING: "Người thân dùng để gắn người mới không còn trong gia phả",
  DEPENDS_ON_FAILED: "Thao tác này dựa trên một thao tác khác không còn áp dụng được",
  PERSON_MAPPED: "Người này đã liên kết với một tài khoản nên không xóa được",
  DELETE_IMPACT_CHANGED:
    "Cây đã thay đổi nên kết quả xóa (những người bị tách ra) khác lúc soạn. Hãy bỏ thao tác này rồi xóa lại",
  DELETION_HAS_MAPPED_PERSON: "Trong số người sẽ xóa cùng có người đã liên kết tài khoản",
  RELATIONSHIP_EXISTS: "Quan hệ này đã có trong gia phả",
  RELATIONSHIP_MISSING: "Quan hệ này không còn trong gia phả",
};

const emptyProfile = (): ProfileShape =>
  Object.fromEntries(PROFILE_FIELDS.map((field) => [field, null])) as ProfileShape;

const graphOf = (persons: Map<string, unknown>, edges: Map<string, EdgeShape>) =>
  new TreeGraph(
    persons.keys(),
    [...edges.values()].map((edge) => ({
      typeCode: edge.type,
      fromPersonId: edge.fromPersonId,
      toPersonId: edge.toPersonId,
    })),
  );

const sortedIds = (pieces: Set<string>[]) => pieces.flatMap((piece) => [...piece]).sort();

/** Các cạnh tạo cùng người mới, như "Thêm thành viên" (con, bố/mẹ, vợ/chồng của người làm mốc). */
export function personCreateEdges(ref: string, person: DraftPersonInput): EdgeShape[] {
  const relation = person.relation;
  if (!relation) return [];
  const id = draftId(ref);
  const base = { parentKind: null, birthOrder: null, marriageStatus: null, marriageOrder: null };
  if (relation.kind === "CHILD")
    return [relation.anchorPersonId, relation.otherParentId]
      .filter((parentId): parentId is string => Boolean(parentId))
      .map((parentId, index) => ({
        ...base,
        id: personEdgeId(ref, index),
        type: "PARENT_CHILD",
        fromPersonId: parentId,
        toPersonId: id,
        parentKind: relation.parentKind ?? "BIOLOGICAL",
        birthOrder: relation.birthOrder ?? null,
      }));
  if (relation.kind === "PARENT")
    return [
      {
        ...base,
        id: personEdgeId(ref, 0),
        type: "PARENT_CHILD",
        fromPersonId: id,
        toPersonId: relation.anchorPersonId,
        parentKind: relation.parentKind ?? "BIOLOGICAL",
      },
    ];
  return [
    {
      ...base,
      id: personEdgeId(ref, 0),
      type: "SPOUSE",
      fromPersonId: relation.anchorPersonId,
      toPersonId: id,
      marriageStatus: relation.marriageStatus ?? "MARRIED",
      marriageOrder: relation.marriageOrder ?? null,
    },
  ];
}

export function applyOps(
  base: BaseTree,
  ops: DraftOp[],
  options: { stale?: ExternalStale } = {},
): OverlayResult {
  const persons = new Map([...base.persons].map(([id, person]) => [id, { ...person }]));
  const edges = new Map([...base.edges].map(([id, edge]) => [id, { ...edge }]));
  const removedPersons = new Map<string, OverlayPerson>();
  const removedEdges = new Map<string, EdgeShape>();
  const personChanges = new Map<string, DraftItemChange>();
  const edgeChanges = new Map<string, DraftItemChange>();
  const failedRefs = new Set<string>();
  const statuses: DraftOpStatus[] = [];

  const removeEdge = (id: string) => {
    const edge = edges.get(id);
    if (!edge) return;
    edges.delete(id);
    if (isDraftId(id)) edgeChanges.delete(id);
    else {
      removedEdges.set(id, edge);
      edgeChanges.set(id, { mark: "REMOVED", fields: [] });
    }
  };
  const removePerson = (id: string) => {
    const person = persons.get(id);
    if (!person) return;
    for (const edge of [...edges.values()])
      if (edge.fromPersonId === id || edge.toPersonId === id) removeEdge(edge.id);
    persons.delete(id);
    if (isDraftId(id)) personChanges.delete(id);
    else {
      removedPersons.set(id, person);
      personChanges.set(id, { mark: "REMOVED", fields: [] });
    }
  };
  /**
   * Như khi ghi vào cây (reconcileChildOrder): chọn "con thứ N" thì người con đang giữ số N và các
   * em lùi một số, cả dãy liền nhau từ 1. Số ngoài khoảng thì để bước chạy thử báo lỗi.
   */
  const placeChild = (childId: string, order: number | null | undefined) => {
    if (order === null || order === undefined) return;
    const all = [...edges.values()];
    const parents = all
      .filter((edge) => edge.type === "PARENT_CHILD" && edge.toPersonId === childId)
      .map((edge) => edge.fromPersonId);
    const placed = placeInBirthSequence(all, parents, childId, order);
    if (!placed) return;
    for (const [siblingId, next] of placed) {
      if (siblingId === childId) continue;
      for (const edge of all) {
        if (edge.type !== "PARENT_CHILD" || edge.toPersonId !== siblingId || edge.birthOrder === next)
          continue;
        edge.birthOrder = next;
        if (isDraftId(edge.id)) continue;
        const change = edgeChanges.get(edge.id);
        if (change?.mark === "REMOVED") continue;
        if (base.edges.get(edge.id)?.birthOrder === next) continue;
        edgeChanges.set(edge.id, {
          mark: "MODIFIED",
          fields: [...new Set([...(change?.fields ?? []), "birthOrder"])],
        });
      }
    }
  };
  /** Như makeRoomForMarriage: chọn lần kết hôn đã có cặp khác thì các cặp từ đó lùi một số. */
  const placeSpouse = (personId: string, partnerId: string, order: number | null | undefined) => {
    if (order === null || order === undefined) return;
    const all = [...edges.values()];
    const placed = placeInMarriageSequence(all, personId, partnerId, order);
    if (!placed) return;
    for (const edge of all) {
      if (edge.type !== "SPOUSE" || (edge.fromPersonId !== personId && edge.toPersonId !== personId))
        continue;
      const partner = edge.fromPersonId === personId ? edge.toPersonId : edge.fromPersonId;
      const next = placed.get(partner);
      if (partner === partnerId || next === undefined || edge.marriageOrder === next) continue;
      edge.marriageOrder = next;
      if (isDraftId(edge.id)) continue;
      const change = edgeChanges.get(edge.id);
      if (change?.mark === "REMOVED" || base.edges.get(edge.id)?.marriageOrder === next) continue;
      edgeChanges.set(edge.id, {
        mark: "MODIFIED",
        fields: [...new Set([...(change?.fields ?? []), "marriageOrder"])],
      });
    }
  };
  /** Lý do một id người không dùng được (null nếu dùng được). */
  const missing = (id: string | null | undefined, reason: string) => {
    if (!id) return null;
    if (isDraftId(id) && failedRefs.has(refOfDraftId(id))) return "DEPENDS_ON_FAILED";
    return persons.has(id) ? null : reason;
  };
  const fieldList = (
    fields: Record<string, unknown>,
    opBase: Record<string, unknown>,
    current: Record<string, unknown>,
  ): DraftFieldConflict[] =>
    Object.entries(fields).map(([field, proposed]) => ({
      field,
      base: field in opBase ? opBase[field] : (current[field] ?? null),
      current: current[field] ?? null,
      proposed,
    }));
  const proposedFields = (fields: Record<string, unknown>): DraftFieldConflict[] =>
    Object.entries(fields)
      .filter(([, value]) => value !== null && !(Array.isArray(value) && !value.length))
      .map(([field, proposed]) => ({ field, base: null, current: null, proposed }));
  const fieldConflicts = (
    fields: Record<string, unknown>,
    opBase: Record<string, unknown>,
    current: Record<string, unknown>,
  ): DraftFieldConflict[] =>
    Object.entries(fields).flatMap(([field, proposed]) =>
      field in opBase &&
      !sameValue(opBase[field], current[field]) &&
      !sameValue(current[field], proposed)
        ? [{ field, base: opBase[field], current: current[field] ?? null, proposed }]
        : [],
    );

  const nameOf = (id: string | null | undefined) => {
    if (!id) return "?";
    const person = persons.get(id) ?? removedPersons.get(id) ?? base.persons.get(id);
    if (!person) return "người không còn trong gia phả";
    return person.code ? `#${person.code} ${String(person.fullName)}` : String(person.fullName);
  };
  const edgeOf = (id: string) => edges.get(id) ?? removedEdges.get(id) ?? base.edges.get(id);
  const edgeLabel = (id: string) => {
    const edge = edgeOf(id);
    return edge ? `${nameOf(edge.fromPersonId)} – ${nameOf(edge.toPersonId)}` : "quan hệ không còn trong gia phả";
  };
  const describe = (op: DraftOp): { label: string; targetId: string | null } => {
    switch (op.kind) {
      case "PERSON_CREATE": {
        const relation = op.person.relation;
        const name = String(op.person.fullName ?? "").trim() || "thành viên mới";
        if (!relation) return { label: `Thêm ${name}`, targetId: draftId(op.ref) };
        const anchors = [relation.anchorPersonId, relation.otherParentId]
          .filter((id): id is string => Boolean(id))
          .map(nameOf)
          .join(" và ");
        const word = relation.kind === "CHILD" ? "con" : relation.kind === "PARENT" ? "bố/mẹ" : "vợ/chồng";
        return { label: `Thêm ${name} làm ${word} của ${anchors}`, targetId: draftId(op.ref) };
      }
      case "PERSON_UPDATE":
        return { label: `Sửa hồ sơ ${nameOf(op.personId)}`, targetId: op.personId };
      case "PERSON_DELETE":
        return { label: `Xóa ${nameOf(op.personId)}`, targetId: op.personId };
      case "REL_CREATE": {
        const { type, fromPersonId, toPersonId } = op.relationship;
        return {
          label:
            type === "SPOUSE"
              ? `Thêm quan hệ vợ chồng: ${nameOf(fromPersonId)} và ${nameOf(toPersonId)}`
              : `Thêm quan hệ: ${nameOf(fromPersonId)} là bố/mẹ của ${nameOf(toPersonId)}`,
          targetId: draftId(op.ref),
        };
      }
      case "REL_UPDATE":
        return { label: `Sửa quan hệ ${edgeLabel(op.relationshipId)}`, targetId: op.relationshipId };
      case "REL_DELETE":
        return { label: `Xóa quan hệ ${edgeLabel(op.relationshipId)}`, targetId: op.relationshipId };
    }
  };

  for (const op of ops) {
    const status: DraftOpStatus = {
      opId: op.id,
      seq: op.seq,
      kind: op.kind,
      ...describe(op),
      state: "OK",
      reason: null,
      message: null,
      fields: [],
      conflicts: [],
    };
    statuses.push(status);
    const fail = (reason: string, message = MESSAGES[reason] ?? reason) => {
      status.state = "STALE";
      status.reason = reason;
      status.message = message;
      if (op.kind === "PERSON_CREATE" || op.kind === "REL_CREATE") failedRefs.add(op.ref);
    };
    const external = options.stale?.get(op.id);
    if (external) {
      fail(external.reason, external.message);
      continue;
    }

    switch (op.kind) {
      case "PERSON_CREATE": {
        const relation = op.person.relation;
        const reason =
          missing(relation?.anchorPersonId, "ANCHOR_MISSING") ??
          missing(relation?.otherParentId, "ANCHOR_MISSING");
        if (reason) {
          fail(reason);
          break;
        }
        const id = draftId(op.ref);
        const profile = normalizeProfileChanges(op.person);
        status.fields = proposedFields(profile);
        persons.set(id, {
          ...emptyProfile(),
          isDeceased: false,
          privateFields: [...DEFAULT_PRIVATE_FIELDS].sort(),
          ...profile,
          id,
          code: null,
        });
        personChanges.set(id, { mark: "ADDED", fields: [] });
        for (const edge of personCreateEdges(op.ref, op.person)) {
          edges.set(edge.id, edge);
          edgeChanges.set(edge.id, { mark: "ADDED", fields: [] });
        }
        if (relation?.kind === "CHILD") placeChild(id, relation.birthOrder);
        if (relation?.kind === "SPOUSE") placeSpouse(relation.anchorPersonId, id, relation.marriageOrder);
        break;
      }

      case "PERSON_UPDATE": {
        const person = persons.get(op.personId);
        const current = base.persons.get(op.personId);
        if (!person || !current) {
          fail("PERSON_MISSING");
          break;
        }
        const fields = normalizeProfileChanges(op.changes);
        status.fields = fieldList(fields, op.base, current);
        status.conflicts = fieldConflicts(fields, op.base, current);
        if (status.conflicts.length) status.state = "SOFT_CONFLICT";
        Object.assign(person, fields);
        const changed = Object.keys(fields).filter(
          (field) => !sameValue(current[field as keyof ProfileShape], fields[field as keyof ProfileShape]),
        );
        if (changed.length) personChanges.set(op.personId, { mark: "MODIFIED", fields: changed });
        break;
      }

      case "PERSON_DELETE": {
        if (!persons.has(op.personId)) {
          fail("PERSON_MISSING");
          break;
        }
        if (base.mappedHere.has(op.personId)) {
          fail("PERSON_MAPPED");
          break;
        }
        const disconnected = sortedIds(
          graphOf(persons, edges).disconnectedAfterPersonRemoval(op.personId),
        );
        if (!sameValue(disconnected, [...op.base.disconnected].sort())) {
          fail("DELETE_IMPACT_CHANGED");
          break;
        }
        if (op.mode === "cascade" && disconnected.some((id) => base.mappedHere.has(id))) {
          fail("DELETION_HAS_MAPPED_PERSON");
          break;
        }
        removePerson(op.personId);
        if (op.mode === "cascade") for (const id of disconnected) removePerson(id);
        break;
      }

      case "REL_CREATE": {
        const relationship = op.relationship;
        const reason =
          missing(relationship.fromPersonId, "PERSON_MISSING") ??
          missing(relationship.toPersonId, "PERSON_MISSING");
        if (reason) {
          fail(reason);
          break;
        }
        const key = edgeKey(relationship.type, relationship.fromPersonId, relationship.toPersonId);
        if ([...edges.values()].some((edge) => edgeKey(edge.type, edge.fromPersonId, edge.toPersonId) === key)) {
          fail("RELATIONSHIP_EXISTS");
          break;
        }
        const parentChild = relationship.type === "PARENT_CHILD";
        const id = draftId(op.ref);
        status.fields = proposedFields(normalizeRelationshipChanges(relationship));
        edges.set(id, {
          id,
          type: relationship.type,
          fromPersonId: relationship.fromPersonId,
          toPersonId: relationship.toPersonId,
          parentKind: parentChild ? (relationship.parentKind ?? "BIOLOGICAL") : null,
          birthOrder: parentChild ? (relationship.birthOrder ?? null) : null,
          marriageStatus: parentChild ? null : (relationship.marriageStatus ?? "MARRIED"),
          marriageOrder: parentChild ? null : (relationship.marriageOrder ?? null),
        });
        edgeChanges.set(id, { mark: "ADDED", fields: [] });
        if (parentChild) placeChild(relationship.toPersonId, relationship.birthOrder);
        break;
      }

      case "REL_UPDATE": {
        const edge = edges.get(op.relationshipId);
        const current = base.edges.get(op.relationshipId);
        if (!edge || !current) {
          fail("RELATIONSHIP_MISSING");
          break;
        }
        const fields = normalizeRelationshipChanges(op.changes);
        const reason =
          missing(fields.fromPersonId, "PERSON_MISSING") ??
          missing(fields.toPersonId, "PERSON_MISSING");
        if (reason) {
          fail(reason);
          break;
        }
        status.fields = fieldList(fields, op.base, current);
        status.conflicts = fieldConflicts(fields, op.base, current);
        if (status.conflicts.length) status.state = "SOFT_CONFLICT";
        Object.assign(edge, fields);
        const changed = Object.keys(fields).filter(
          (field) => !sameValue(current[field as keyof EdgeShape], fields[field as keyof EdgeShape]),
        );
        if (changed.length) edgeChanges.set(op.relationshipId, { mark: "MODIFIED", fields: changed });
        if (edge.type === "PARENT_CHILD" && fields.birthOrder !== undefined)
          placeChild(edge.toPersonId, fields.birthOrder);
        break;
      }

      case "REL_DELETE": {
        const edge = edges.get(op.relationshipId);
        if (!edge) {
          fail("RELATIONSHIP_MISSING");
          break;
        }
        const disconnected = sortedIds(
          graphOf(persons, edges).disconnectedAfterEdgeRemoval({
            typeCode: edge.type,
            fromPersonId: edge.fromPersonId,
            toPersonId: edge.toPersonId,
          }),
        );
        if (!sameValue(disconnected, [...op.base.disconnected].sort())) {
          fail("DELETE_IMPACT_CHANGED");
          break;
        }
        if (op.mode === "cascade" && disconnected.some((id) => base.mappedHere.has(id))) {
          fail("DELETION_HAS_MAPPED_PERSON");
          break;
        }
        removeEdge(op.relationshipId);
        if (op.mode === "cascade") for (const id of disconnected) removePerson(id);
        break;
      }
    }
  }

  return {
    persons,
    edges,
    removedPersons,
    removedEdges,
    changes: {
      persons: Object.fromEntries(personChanges),
      relationships: Object.fromEntries(edgeChanges),
      ops: statuses,
    },
  };
}

// ── Soạn bản nháp ──────────────────────────────────────────────────────

/** Một thao tác người dùng vừa làm trên giao diện (chưa có giá trị gốc, chưa gộp). */
export type DraftIntent =
  | { kind: "PERSON_CREATE"; person: DraftPersonInput }
  | { kind: "PERSON_UPDATE"; personId: string; changes: ProfileChanges }
  | { kind: "PERSON_DELETE"; personId: string; mode: DeletionMode | null }
  | { kind: "REL_CREATE"; relationship: DraftRelationshipInput }
  | { kind: "REL_UPDATE"; relationshipId: string; changes: RelationshipChanges }
  | { kind: "REL_DELETE"; relationshipId: string; mode: DeletionMode | null };

const composeError = (code: string, message: string) =>
  new BadRequestException({ code, message });

/**
 * Thêm một thao tác vào bản nháp và gộp với các thao tác đã có:
 * - Sửa người mới (hoặc quan hệ mới) thì sửa luôn thao tác tạo; xóa thì bỏ thao tác tạo và
 *   mọi thao tác dựa trên người mới đó.
 * - Sửa lại cùng một người (hoặc quan hệ) chỉ giữ một thao tác; giá trị gốc là lúc sửa lần đầu.
 *   Sửa về đúng giá trị đang có trong cây thì bỏ trường đó.
 * - Xóa người hay quan hệ thì bỏ các thao tác sửa nó trước đó.
 * `base` là cây hiện tại (chưa có bản nháp). Trả về danh sách thao tác mới và id của người hay
 * quan hệ vừa tạo (nếu có).
 */
export function composeOp<T extends DraftOp>(
  ops: T[],
  intent: DraftIntent,
  context: {
    base: BaseTree;
    newRef: () => string;
    /** Tạo thao tác mới (gán id, seq). */
    make: (body: DraftOpBody) => T;
    /** Thay nội dung một thao tác cũ, giữ id. */
    replace: (op: T, body: DraftOpBody) => T;
  },
): { ops: T[]; createdId: string | null } {
  const { base, make, replace } = context;
  const overlay = applyOps(base, ops);
  const createOf = (id: string) =>
    ops.find(
      (op) =>
        (op.kind === "PERSON_CREATE" || op.kind === "REL_CREATE") && op.ref === refOfDraftId(id),
    );
  const swap = (target: T, body: DraftOpBody) => ops.map((op) => (op === target ? replace(op, body) : op));

  switch (intent.kind) {
    case "PERSON_CREATE": {
      const ref = context.newRef();
      return {
        ops: [...ops, make({ kind: "PERSON_CREATE", ref, person: intent.person })],
        createdId: draftId(ref),
      };
    }

    case "REL_CREATE": {
      const ref = context.newRef();
      return {
        ops: [...ops, make({ kind: "REL_CREATE", ref, relationship: intent.relationship })],
        createdId: draftId(ref),
      };
    }

    case "PERSON_UPDATE": {
      if (!overlay.persons.has(intent.personId))
        throw composeError("PERSON_NOT_FOUND", "Không tìm thấy thành viên trong bản nháp");
      if (isDraftId(intent.personId)) {
        const create = createOf(intent.personId) as Extract<T, { kind: "PERSON_CREATE" }>;
        const person = { ...create.person, ...intent.changes } as DraftPersonInput;
        if (intent.changes.isDeceased === false)
          Object.assign(person, { deathDate: null, deathPlace: null, burialPlace: null });
        return { ops: swap(create, { kind: "PERSON_CREATE", ref: create.ref, person }), createdId: null };
      }
      const current = base.persons.get(intent.personId)!;
      const previous = ops.find(
        (op) => op.kind === "PERSON_UPDATE" && op.personId === intent.personId,
      ) as Extract<T, { kind: "PERSON_UPDATE" }> | undefined;
      const changes = { ...(previous?.changes ?? {}), ...intent.changes } as Record<string, unknown>;
      const normalized = normalizeProfileChanges(changes) as Record<string, unknown>;
      const opBase: Record<string, unknown> = { ...(previous?.base ?? {}) };
      for (const field of Object.keys(normalized))
        if (!(field in opBase)) opBase[field] = current[field as keyof ProfileShape] ?? null;
      // Trường sửa về đúng giá trị gốc lúc soạn thì không còn là thay đổi.
      for (const field of Object.keys(normalized))
        if (sameValue(normalized[field], opBase[field])) {
          delete normalized[field];
          delete opBase[field];
        }
      const body: DraftOpBody = {
        kind: "PERSON_UPDATE",
        personId: intent.personId,
        changes: normalized as ProfileChanges,
        base: opBase,
      };
      if (!Object.keys(normalized).length)
        return { ops: previous ? ops.filter((op) => op !== previous) : ops, createdId: null };
      return { ops: previous ? swap(previous, body) : [...ops, make(body)], createdId: null };
    }

    case "PERSON_DELETE": {
      if (!overlay.persons.has(intent.personId))
        throw composeError("PERSON_NOT_FOUND", "Không tìm thấy thành viên trong bản nháp");
      if (isDraftId(intent.personId))
        return {
          ops: withoutOps(ops, new Set([createOf(intent.personId)!])),
          createdId: null,
        };
      // Bỏ các thao tác sửa người này và các quan hệ mới nối với người này (sẽ mất cùng).
      const dropped = new Set(
        ops.filter(
          (op) =>
            (op.kind === "PERSON_UPDATE" && op.personId === intent.personId) ||
            (op.kind === "REL_CREATE" &&
              (op.relationship.fromPersonId === intent.personId ||
                op.relationship.toPersonId === intent.personId)) ||
            (op.kind === "REL_UPDATE" && edgeTouches(base, op.relationshipId, intent.personId)),
        ),
      );
      const kept = withoutOps(ops, dropped);
      const after = applyOps(base, kept);
      if (!after.persons.has(intent.personId))
        throw composeError("PERSON_NOT_FOUND", "Không tìm thấy thành viên trong bản nháp");
      const disconnected = sortedIds(
        graphOf(after.persons, after.edges).disconnectedAfterPersonRemoval(intent.personId),
      );
      assertMode(disconnected, intent.mode);
      return {
        ops: [
          ...kept,
          make({
            kind: "PERSON_DELETE",
            personId: intent.personId,
            mode: disconnected.length ? intent.mode : null,
            base: { disconnected },
          }),
        ],
        createdId: null,
      };
    }

    case "REL_UPDATE": {
      const edge = overlay.edges.get(intent.relationshipId);
      if (!edge) throw composeError("RELATIONSHIP_NOT_FOUND", "Không tìm thấy quan hệ trong bản nháp");
      const id = intent.relationshipId;
      if (isDraftId(id)) {
        const create = createOf(id)!;
        if (create.kind === "REL_CREATE") {
          const relationship = { ...create.relationship, ...intent.changes } as DraftRelationshipInput;
          return { ops: swap(create, { kind: "REL_CREATE", ref: create.ref, relationship }), createdId: null };
        }
        // Quan hệ tạo cùng người mới: chỉ đổi được thuộc tính, không đổi người trong quan hệ.
        const create2 = create as Extract<T, { kind: "PERSON_CREATE" }>;
        const changes = intent.changes as Record<string, unknown>;
        if (
          (changes.type !== undefined && changes.type !== edge.type) ||
          (changes.fromPersonId !== undefined && changes.fromPersonId !== edge.fromPersonId) ||
          (changes.toPersonId !== undefined && changes.toPersonId !== edge.toPersonId)
        )
          throw composeError(
            "DRAFT_EDGE_LOCKED",
            "Quan hệ này được tạo cùng thành viên mới. Hãy sửa thành viên mới hoặc xóa rồi thêm lại",
          );
        const relation = { ...create2.person.relation! };
        for (const field of RELATIONSHIP_ATTRIBUTES)
          if (changes[field] !== undefined) Object.assign(relation, { [field]: changes[field] });
        return {
          ops: swap(create2, {
            kind: "PERSON_CREATE",
            ref: create2.ref,
            person: { ...create2.person, relation },
          }),
          createdId: null,
        };
      }
      const current = base.edges.get(id)!;
      const previous = ops.find(
        (op) => op.kind === "REL_UPDATE" && op.relationshipId === id,
      ) as Extract<T, { kind: "REL_UPDATE" }> | undefined;
      const normalized = normalizeRelationshipChanges({
        ...(previous?.changes ?? {}),
        ...intent.changes,
      }) as Record<string, unknown>;
      const opBase: Record<string, unknown> = { ...(previous?.base ?? {}) };
      for (const field of Object.keys(normalized))
        if (!(field in opBase)) opBase[field] = current[field as keyof EdgeShape] ?? null;
      for (const field of Object.keys(normalized))
        if (sameValue(normalized[field], opBase[field])) {
          delete normalized[field];
          delete opBase[field];
        }
      const body: DraftOpBody = {
        kind: "REL_UPDATE",
        relationshipId: id,
        changes: normalized as RelationshipChanges,
        base: opBase,
      };
      if (!Object.keys(normalized).length)
        return { ops: previous ? ops.filter((op) => op !== previous) : ops, createdId: null };
      return { ops: previous ? swap(previous, body) : [...ops, make(body)], createdId: null };
    }

    case "REL_DELETE": {
      const id = intent.relationshipId;
      if (!overlay.edges.has(id))
        throw composeError("RELATIONSHIP_NOT_FOUND", "Không tìm thấy quan hệ trong bản nháp");
      if (isDraftId(id)) {
        const create = createOf(id)!;
        if (create.kind === "PERSON_CREATE")
          throw composeError(
            "DRAFT_EDGE_LOCKED",
            "Quan hệ này được tạo cùng thành viên mới. Hãy xóa thành viên mới nếu không cần nữa",
          );
        return { ops: ops.filter((op) => op !== create), createdId: null };
      }
      const kept = ops.filter((op) => !(op.kind === "REL_UPDATE" && op.relationshipId === id));
      const after = applyOps(base, kept);
      const edge = after.edges.get(id);
      if (!edge) throw composeError("RELATIONSHIP_NOT_FOUND", "Không tìm thấy quan hệ trong bản nháp");
      const disconnected = sortedIds(
        graphOf(after.persons, after.edges).disconnectedAfterEdgeRemoval({
          typeCode: edge.type,
          fromPersonId: edge.fromPersonId,
          toPersonId: edge.toPersonId,
        }),
      );
      assertMode(disconnected, intent.mode);
      return {
        ops: [
          ...kept,
          make({
            kind: "REL_DELETE",
            relationshipId: id,
            mode: disconnected.length ? intent.mode : null,
            base: { disconnected },
          }),
        ],
        createdId: null,
      };
    }
  }
}

function edgeTouches(base: BaseTree, relationshipId: string, personId: string) {
  const edge = base.edges.get(relationshipId);
  return Boolean(edge && (edge.fromPersonId === personId || edge.toPersonId === personId));
}

function assertMode(disconnected: string[], mode: DeletionMode | null) {
  if (disconnected.length && !mode)
    throw new ConflictException({
      code: "DELETION_MODE_REQUIRED",
      message:
        "Thao tác này làm một số người không còn nối với cây. Hãy chọn giữ lại họ hoặc xóa cùng",
    });
}
