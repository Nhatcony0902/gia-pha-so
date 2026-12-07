import type {
  FamilyTreeGraph,
  Gender,
  MarriageStatus,
  ParentKind,
  PersonCreateRelation,
  PersonNode,
  PrimitiveRelationship,
} from "@family-tree/shared-types";
import { capitalize, marriageStatusLabel } from "@family-tree/shared-types/kinship";
import {
  maxBirthOrder,
  maxMarriageOrder,
  numberedMarriages,
  numberedSiblings,
  siblingsInSequence,
} from "@family-tree/shared-types/person";
import { Baby, Droplet, GitFork, HandHeart, Heart, Unlink, UsersRound } from "lucide-react";
import { useMemo } from "react";
import { Avatar } from "../../components/ui/Avatar";
import { Badge, CodeBadge } from "../../components/ui/Badge";
import { PersonPicker } from "../../components/ui/PersonPicker";
import { RequiredMark } from "../../components/ui/RequiredMark";
import { Select, type SelectOption } from "../../components/ui/Select";
import { formLabelClass, surfaceCardClass } from "../../lib/ui-classes";
import { draftChangesOf } from "../drafts/marks";
import { lifespanText } from "../family-tree/card-layout";
import { marriageStatusOptions } from "../family-tree/ManagementDialogs";
import { permissionSets } from "../family-tree/permissions";
import { useKinshipTerms } from "../kinship/useKinship";
import { CardHeader } from "../overview/CardHeader";

/** "NONE": trưởng họ thêm người chưa gắn vào cây (một nhánh riêng). */
export type RelationKind = "CHILD" | "SPOUSE" | "PARENT" | "NONE";

/** Quan hệ gắn kèm khi tạo người mới. Số thứ tự để dạng chuỗi như ô chọn. */
export type RelationValue = {
  kind: RelationKind;
  /** Người thân khi là vợ/chồng hoặc bố/mẹ của người đó. */
  anchorPersonId: string;
  /** Khi là con: bố và mẹ, để trống được một trong hai. */
  fatherId: string;
  motherId: string;
  /** Con ruột/nuôi (khi là con), bố/mẹ ruột/nuôi (khi là bố/mẹ). */
  parentKind: ParentKind;
  birthOrder: string;
  marriageStatus: MarriageStatus;
  marriageOrder: string;
};

/** Giá trị ban đầu theo đường dẫn (?relation=CHILD|SPOUSE|PARENT&anchor=...). */
export function initialRelation(params: URLSearchParams): RelationValue {
  const kind = params.get("relation");
  return {
    kind: kind === "SPOUSE" || kind === "PARENT" ? kind : "CHILD",
    anchorPersonId: params.get("anchor") ?? "",
    fatherId: "",
    motherId: "",
    parentKind: "BIOLOGICAL",
    birthOrder: "",
    marriageStatus: "MARRIED",
    marriageOrder: "",
  };
}

/** Cây đang xem, bỏ những người và quan hệ mà bản nháp sẽ xóa. */
function liveTree(graph: FamilyTreeGraph) {
  const changes = draftChangesOf(graph);
  const edges = graph.edges.filter(
    (edge) => changes?.relationships[edge.id]?.mark !== "REMOVED",
  );
  const nodes = graph.nodes.filter((node) => changes?.persons[node.id]?.mark !== "REMOVED");
  return { nodes, edges, byId: new Map(nodes.map((node) => [node.id, node])) };
}

const spouseIdsOf = (edges: readonly PrimitiveRelationship[], personId: string) =>
  edges
    .filter(
      (edge) =>
        edge.type === "SPOUSE" && (edge.fromPersonId === personId || edge.toPersonId === personId),
    )
    .map((edge) => (edge.fromPersonId === personId ? edge.toPersonId : edge.fromPersonId));

const parentIdsOf = (value: RelationValue) => [value.fatherId, value.motherId].filter(Boolean);

/** Id tạm của người mới trong các dãy thứ tự (chưa có id thật). */
const NEW_ID = "__new__";

/**
 * Điền giá trị mặc định khi đổi quan hệ hay người thân: mở trang từ "Thêm con" của một người thì
 * người đó thành bố hoặc mẹ theo giới tính; con thứ mấy và lần kết hôn mặc định là sau cùng.
 */
export function withRelationDefaults(graph: FamilyTreeGraph, value: RelationValue): RelationValue {
  const { edges, byId } = liveTree(graph);
  let next = value;
  if (next.kind === "CHILD" && next.anchorPersonId && !next.fatherId && !next.motherId) {
    const anchor = byId.get(next.anchorPersonId);
    next = {
      ...next,
      anchorPersonId: "",
      ...(anchor?.gender === "FEMALE" ? { motherId: anchor.id } : anchor ? { fatherId: anchor.id } : {}),
    };
  }
  const parents = parentIdsOf(next);
  return {
    ...next,
    birthOrder:
      next.kind === "CHILD" && parents.length ? String(maxBirthOrder(edges, parents)) : "",
    marriageOrder:
      next.kind === "SPOUSE" && next.anchorPersonId
        ? String(maxMarriageOrder(edges, next.anchorPersonId))
        : "",
  };
}

/**
 * Bố mẹ đang có của `childId` làm người mới (giới tính `gender`) không thêm được, vì một người có
 * nhiều nhất một bố và một mẹ (tính cả ruột và nuôi). Trả lời nhắn, hoặc null nếu thêm được.
 */
function parentProblem(
  edges: readonly PrimitiveRelationship[],
  byId: ReadonlyMap<string, PersonNode>,
  childId: string,
  gender: Gender | "",
) {
  const parents = edges
    .filter((edge) => edge.type === "PARENT_CHILD" && edge.toPersonId === childId)
    .map((edge) => byId.get(edge.fromPersonId))
    .filter((person) => person !== undefined);
  const name = byId.get(childId)?.fullName ?? "Người này";
  if (parents.length >= 2)
    return `${name} đã có đủ bố và mẹ (tính cả ruột và nuôi). Một người có nhiều nhất một bố và một mẹ`;
  const same = parents.find(
    (person) => (gender === "MALE" || gender === "FEMALE") && person.gender === gender,
  );
  if (same)
    return `${name} đã có ${gender === "MALE" ? "bố" : "mẹ"} là ${same.fullName}. Một người có nhiều nhất một bố và một mẹ`;
  // Quy tắc cố định: dâu/rể (chưa có bố mẹ trong cây, vợ/chồng có bố mẹ trong cây) không thêm tổ tiên.
  const hasParents = (id: string) =>
    edges.some((edge) => edge.type === "PARENT_CHILD" && edge.toPersonId === id);
  if (!parents.length && spouseIdsOf(edges, childId).some(hasParents))
    return `${name} là dâu/rể nên không thêm bố mẹ, tổ tiên của họ vào cây`;
  return null;
}

/**
 * Đổi lựa chọn trên form thành quan hệ gửi lên máy chủ. Thiếu hoặc sai thì trả lời nhắn để báo,
 * trước khi gửi (máy chủ vẫn kiểm lại). `newGender`: giới tính đang chọn của người mới.
 */
export function relationToRequest(
  graph: FamilyTreeGraph,
  value: RelationValue,
  newGender: Gender | "",
): { relation: PersonCreateRelation | null; error: string | null } {
  const { edges, byId } = liveTree(graph);
  const sets = permissionSets(graph.permissions);
  const isOwner = graph.permissions.isOwner;
  const fail = (error: string) => ({ relation: null, error });
  if (value.kind === "NONE")
    return isOwner ? { relation: null, error: null } : fail("Hãy chọn người thân để gắn thành viên mới vào cây");
  if (value.kind === "CHILD") {
    const parents = parentIdsOf(value);
    if (!parents.length) return fail("Hãy chọn bố hoặc mẹ của người mới (để trống được một trong hai)");
    // Người làm mốc phải thuộc nhánh người dùng quản lý; người còn lại chỉ cần là vợ/chồng trong nhánh.
    const anchor = parents.find((id) => sets.addRelative.has(id));
    if (!anchor) return fail("Cần ít nhất một trong bố, mẹ là người thuộc nhánh bạn quản lý");
    const order = Number(value.birthOrder);
    const max = maxBirthOrder(edges, parents);
    if (!Number.isInteger(order) || order < 1 || order > max)
      return fail(`Hãy chọn con thứ mấy, từ 1 đến ${max}`);
    return {
      relation: {
        kind: "CHILD",
        anchorPersonId: anchor,
        otherParentId: parents.find((id) => id !== anchor) ?? null,
        parentKind: value.parentKind,
        birthOrder: order,
      },
      error: null,
    };
  }
  if (!value.anchorPersonId) return fail("Hãy chọn người thân");
  if (value.kind === "SPOUSE") {
    const order = Number(value.marriageOrder);
    const max = maxMarriageOrder(edges, value.anchorPersonId);
    if (!Number.isInteger(order) || order < 1 || order > max)
      return fail(`Hãy chọn lần kết hôn, từ 1 đến ${max}`);
    return {
      relation: {
        kind: "SPOUSE",
        anchorPersonId: value.anchorPersonId,
        marriageStatus: value.marriageStatus,
        marriageOrder: order,
      },
      error: null,
    };
  }
  const problem = parentProblem(edges, byId, value.anchorPersonId, newGender);
  if (problem) return fail(problem);
  return {
    relation: { kind: "PARENT", anchorPersonId: value.anchorPersonId, parentKind: value.parentKind },
    error: null,
  };
}

function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <span>
      {children}
      {required && <RequiredMark />}
    </span>
  );
}

/** Một dòng trong danh sách người thân: số thứ tự (nếu có), ảnh, mã, tên, năm sinh – mất. */
function RelativeRow({
  person,
  order,
  note,
  newPerson,
}: {
  person?: PersonNode | undefined;
  order?: number | null;
  note?: string | null;
  /** Dòng của người mới: họ tên và giới tính đang nhập. */
  newPerson?: { name: string; gender: Gender | "" };
}) {
  const years = person ? lifespanText(person) : null;
  const newName = newPerson?.name.trim();
  return (
    <li className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm">
      {order !== undefined && (
        <span className="w-6 shrink-0 text-center text-xs font-bold text-ink-muted tabular-nums">
          {order ?? "–"}
        </span>
      )}
      {person ? (
        <Avatar name={person.fullName} src={person.avatarUrl} gender={person.gender} deceased={person.isDeceased} size="sm" />
      ) : (
        <Avatar name={newName ?? ""} gender={newPerson?.gender || undefined} size="sm" />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          {person && person.code > 0 && <CodeBadge code={person.code} />}
          {person ? (
            <span className="truncate font-semibold text-ink">{person.fullName}</span>
          ) : newName ? (
            <span className="truncate font-semibold text-ink">{newName}</span>
          ) : (
            <span className="truncate text-ink-subtle italic">Chưa nhập họ tên</span>
          )}
          {newPerson && <Badge tone="accent">Người mới</Badge>}
        </span>
        {(years || note) && (
          <span className="block text-xs text-ink-subtle">{[years, note].filter(Boolean).join(" · ")}</span>
        )}
      </span>
    </li>
  );
}

function RelativeList({ title, empty, children }: { title: string; empty?: string | undefined; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 rounded-xl border border-border-default bg-surface-soft p-3">
      <p className="m-0 text-xs font-bold text-ink-label">{title}</p>
      {empty ? (
        <p className="m-0 text-sm text-ink-subtle">{empty}</p>
      ) : (
        <ul className="m-0 grid list-none gap-1 p-0">{children}</ul>
      )}
    </div>
  );
}

/** Danh sách theo thứ tự, người mới chèn vào vị trí `order` (tính từ 1). */
function withNewAt(ids: string[], order: number) {
  const rows = [...ids];
  rows.splice(Math.max(0, Math.min(order, rows.length + 1) - 1), 0, NEW_ID);
  return rows;
}

/**
 * Gắn người mới vào cây ngay khi tạo: con (chọn bố, mẹ), vợ/chồng, hoặc bố/mẹ của một người.
 * Chọn người thân thì hiện luôn những người đang có ở vị trí đó (các con, các vợ/chồng, bố mẹ),
 * và người mới được xếp vào danh sách theo thứ tự đang chọn. Người không phải trưởng họ chỉ chọn
 * được người trong nhánh mình quản lý.
 */
export function RelationPicker({
  graph,
  value,
  onChange: setValue,
  newName,
  newGender,
}: {
  graph: FamilyTreeGraph;
  value: RelationValue;
  onChange: (value: RelationValue) => void;
  /** Họ tên và giới tính đang nhập của người mới, để hiện trong danh sách và kiểm bố/mẹ. */
  newName: string;
  newGender: Gender | "";
}) {
  const terms = useKinshipTerms();
  const { nodes, edges, byId } = useMemo(() => liveTree(graph), [graph]);
  const sets = permissionSets(graph.permissions);
  const isOwner = graph.permissions.isOwner;
  const newPerson = { name: newName, gender: newGender };
  // Đổi quan hệ, người thân hay bố/mẹ thì điền lại số thứ tự mặc định.
  const onChange = (next: RelationValue) =>
    setValue(
      next.kind !== value.kind ||
        next.anchorPersonId !== value.anchorPersonId ||
        next.fatherId !== value.fatherId ||
        next.motherId !== value.motherId
        ? withRelationDefaults(graph, next)
        : next,
    );
  const fatherWord = capitalize(terms.role("PARENT", "MALE"));
  const motherWord = capitalize(terms.role("PARENT", "FEMALE"));
  const parentWord = capitalize(terms.parentWord);
  const spousesOf = (id: string) =>
    spouseIdsOf(edges, id).map((spouseId) => byId.get(spouseId)).filter((person) => person !== undefined);

  /**
   * Người chọn được làm bố (hoặc mẹ). Đã chọn người kia thì chỉ là vợ/chồng của người kia. Phải có
   * ít nhất một người thuộc nhánh mình quản lý; người còn lại có thể là dâu/rể trong nhánh.
   */
  const parentChoices = (role: "father" | "mother", otherId: string) => {
    const fits = (person: PersonNode) =>
      role === "father" ? person.gender !== "FEMALE" : person.gender !== "MALE";
    if (otherId) {
      const otherIsAnchor = sets.addRelative.has(otherId);
      return spousesOf(otherId).filter(
        (person) =>
          fits(person) && (sets.addRelative.has(person.id) || (otherIsAnchor && sets.structure.has(person.id))),
      );
    }
    return nodes.filter(
      (person) =>
        fits(person) &&
        (sets.addRelative.has(person.id) ||
          spouseIdsOf(edges, person.id).some((id) => sets.addRelative.has(id))),
    );
  };
  // Bố/mẹ của: chỉ hiện người còn nhận thêm được bố/mẹ có giới tính của người mới (chưa đủ bố mẹ,
  // chưa có bố khi người mới là nam / chưa có mẹ khi là nữ, không phải dâu/rể).
  const anchors = nodes.filter((person) =>
    value.kind === "PARENT"
      ? sets.parentEditable.has(person.id) && !parentProblem(edges, byId, person.id, newGender)
      : sets.addRelative.has(person.id),
  );
  const branchRoots = graph.permissions.branchRootIds
    .map((id) => byId.get(id))
    .filter((person) => person !== undefined);
  const problem = relationToRequest(graph, value, newGender).error;
  const numberOptions = (max: number, label: (order: number) => string): SelectOption<string>[] =>
    Array.from({ length: max }, (_, index) => ({ value: String(index + 1), label: label(index + 1) }));

  const kindOptions: SelectOption<RelationKind>[] = [
    { value: "CHILD", label: "Con của", icon: Baby, description: `Chọn ${terms.role("PARENT", "MALE")}, ${terms.role("PARENT", "FEMALE")} của người mới` },
    {
      value: "SPOUSE",
      label: `${capitalize(terms.spouseWord)} của`,
      icon: Heart,
      description: `Người mới là ${terms.role("SPOUSE", "FEMALE")} hoặc ${terms.role("SPOUSE", "MALE")}`,
    },
    {
      value: "PARENT",
      label: `${parentWord} của`,
      icon: UsersRound,
      description: `Người mới là ${terms.role("PARENT", "MALE")} hoặc ${terms.role("PARENT", "FEMALE")}`,
    },
    ...(isOwner
      ? [{ value: "NONE" as const, label: "Chưa gắn vào cây", icon: Unlink, description: "Người mới là một nhánh riêng" }]
      : []),
  ];
  const kindField = (
    <div className={formLabelClass}>
      <Label required>Người mới là</Label>
      <Select<RelationKind>
        label="Quan hệ của người mới"
        value={value.kind}
        onChange={(kind) =>
          onChange({ ...value, kind, anchorPersonId: "", fatherId: "", motherId: "", parentKind: "BIOLOGICAL" })
        }
        options={kindOptions}
      />
    </div>
  );
  /** Ô chọn ruột / nuôi (con ruột hay nuôi, bố mẹ ruột hay nuôi). */
  const parentKindField = (label: string) => (
    <div className={formLabelClass}>
      <Label required>{label}</Label>
      <Select<ParentKind>
        label={label}
        value={value.parentKind}
        onChange={(parentKind) => onChange({ ...value, parentKind })}
        options={[
          { value: "BIOLOGICAL", label: "Ruột", icon: Droplet },
          { value: "ADOPTIVE", label: "Nuôi", icon: HandHeart },
        ]}
      />
    </div>
  );

  // Con: dãy con của đúng cặp bố mẹ đã chọn (chỉ chọn mẹ thì là con riêng của mẹ).
  const parents = parentIdsOf(value);
  const numbered = parents.length ? numberedSiblings(edges, parents) : [];
  const unnumbered = parents.length
    ? siblingsInSequence(edges, parents).filter((id) => !numbered.some((item) => item.childId === id))
    : [];
  const maxOrder = parents.length ? maxBirthOrder(edges, parents) : 1;
  const chosenOrder = Number(value.birthOrder) || maxOrder;
  const childRows = withNewAt(numbered.map((item) => item.childId), chosenOrder);
  const familyTitle =
    value.fatherId && value.motherId
      ? `Con chung của ${byId.get(value.fatherId)?.fullName} và ${byId.get(value.motherId)?.fullName}`
      : `Con riêng của ${byId.get(parents[0] ?? "")?.fullName ?? ""}`;

  // Vợ/chồng và bố mẹ đang có của người thân.
  const anchor = byId.get(value.anchorPersonId);
  const marriages = anchor ? numberedMarriages(edges, anchor.id) : [];
  const unnumberedSpouses = anchor
    ? spouseIdsOf(edges, anchor.id).filter((id) => !marriages.some((item) => item.partnerId === id))
    : [];
  const maxMarriage = anchor ? maxMarriageOrder(edges, anchor.id) : 1;
  const chosenMarriage = Number(value.marriageOrder) || maxMarriage;
  const marriageRows = withNewAt(marriages.map((item) => item.partnerId), chosenMarriage);
  const statusWith = (partnerId: string) => {
    const edge = edges.find(
      (item) =>
        item.type === "SPOUSE" &&
        [item.fromPersonId, item.toPersonId].includes(partnerId) &&
        [item.fromPersonId, item.toPersonId].includes(anchor?.id ?? ""),
    );
    return edge?.marriageStatus ? marriageStatusLabel[edge.marriageStatus] : null;
  };
  const parentEdges = anchor
    ? edges.filter((edge) => edge.type === "PARENT_CHILD" && edge.toPersonId === anchor.id)
    : [];

  return (
    <section className={`${surfaceCardClass} p-5`}>
      <CardHeader Icon={GitFork} title="Quan hệ" className="mb-2" />
      <div className="mt-0 mb-4 text-sm text-ink-subtle">
        {isOwner ? (
          "Bạn là trưởng họ: thêm được người vào mọi nhánh."
        ) : branchRoots.length ? (
          <span className="flex flex-wrap items-center gap-1.5">
            Nhánh bạn quản lý:
            {branchRoots.map((root) => (
              <span
                key={root.id}
                className="inline-flex items-center gap-1 rounded-full border border-border-default bg-surface-soft py-0.5 pr-2.5 pl-1 text-xs font-semibold text-ink-soft"
              >
                <CodeBadge code={root.code} /> {root.fullName}
              </span>
            ))}
          </span>
        ) : (
          "Chọn người thân trong nhánh bạn quản lý."
        )}
      </div>

      {value.kind === "CHILD" ? (
        <div className="grid gap-4">
          {/* Hai cột: quan hệ | ruột/nuôi, bố | mẹ, con thứ mấy. */}
          <div className="grid gap-4 md:grid-cols-2">
            {kindField}
            {parentKindField("Con ruột hay con nuôi")}
            <div className={formLabelClass}>
              <Label>{fatherWord}</Label>
              <PersonPicker
                label={fatherWord}
                persons={parentChoices("father", value.motherId)}
                value={value.fatherId}
                onChange={(fatherId) => onChange({ ...value, fatherId })}
                allowClear
                placeholder={`Chọn ${terms.role("PARENT", "MALE")}`}
                emptyText={value.motherId ? `Chưa có ${terms.spouseWord} nào trong cây` : "Không có người phù hợp"}
              />
            </div>
            <div className={formLabelClass}>
              <Label>{motherWord}</Label>
              <PersonPicker
                label={motherWord}
                persons={parentChoices("mother", value.fatherId)}
                value={value.motherId}
                onChange={(motherId) => onChange({ ...value, motherId })}
                allowClear
                placeholder={`Chọn ${terms.role("PARENT", "FEMALE")}`}
                emptyText={value.fatherId ? `Chưa có ${terms.spouseWord} nào trong cây` : "Không có người phù hợp"}
              />
            </div>
            {parents.length > 0 && (
              <div className={formLabelClass}>
                <Label required>Con thứ mấy</Label>
                <Select<string>
                  label="Con thứ mấy"
                  value={String(chosenOrder)}
                  onChange={(birthOrder) => onChange({ ...value, birthOrder })}
                  options={numberOptions(maxOrder, (order) => `Con thứ ${order}`)}
                />
              </div>
            )}
          </div>
          {parents.length > 0 && (
            <>
              <RelativeList title={familyTitle}>
                {childRows.map((id, index) =>
                  id === NEW_ID ? (
                    <RelativeRow key={NEW_ID} order={index + 1} newPerson={newPerson} />
                  ) : (
                    <RelativeRow key={id} person={byId.get(id)} order={index + 1} />
                  ),
                )}
                {unnumbered.map((id) => (
                  <RelativeRow key={id} person={byId.get(id)} order={null} note="chưa rõ thứ tự" />
                ))}
              </RelativeList>
            </>
          )}
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            {kindField}
            {value.kind !== "NONE" && (
              <div className={formLabelClass}>
                <Label required>Người thân</Label>
                <PersonPicker
                  label="Người thân"
                  persons={anchors}
                  value={value.anchorPersonId}
                  onChange={(anchorPersonId) => onChange({ ...value, anchorPersonId })}
                  allowClear
                  placeholder="Chọn người thân"
                />
              </div>
            )}
            {value.kind === "SPOUSE" && anchor && (
              <>
                <div className={formLabelClass}>
                  <Label required>Tình trạng hôn nhân</Label>
                  <Select<MarriageStatus>
                    label="Tình trạng hôn nhân"
                    value={value.marriageStatus}
                    onChange={(marriageStatus) => onChange({ ...value, marriageStatus })}
                    options={marriageStatusOptions}
                  />
                </div>
                <div className={formLabelClass}>
                  <Label required>Lần kết hôn</Label>
                  <Select<string>
                    label="Lần kết hôn"
                    value={String(chosenMarriage)}
                    onChange={(marriageOrder) => onChange({ ...value, marriageOrder })}
                    options={numberOptions(maxMarriage, (order) => `Lần thứ ${order}`)}
                  />
                </div>
              </>
            )}
            {value.kind === "PARENT" && anchor && parentKindField(`${parentWord} ruột hay nuôi`)}
          </div>

          {value.kind === "SPOUSE" && anchor && (
            <RelativeList title={`${capitalize(terms.spouseWord)} của ${anchor.fullName}`}>
              {marriageRows.map((id, index) =>
                id === NEW_ID ? (
                  <RelativeRow
                    key={NEW_ID}
                    order={index + 1}
                    newPerson={newPerson}
                    note={marriageStatusLabel[value.marriageStatus]}
                  />
                ) : (
                  <RelativeRow key={id} person={byId.get(id)} order={index + 1} note={statusWith(id)} />
                ),
              )}
              {unnumberedSpouses.map((id) => (
                <RelativeRow
                  key={id}
                  person={byId.get(id)}
                  order={null}
                  note={[statusWith(id), "chưa rõ lần thứ mấy"].filter(Boolean).join(" · ")}
                />
              ))}
            </RelativeList>
          )}

          {value.kind === "PARENT" && anchor && (
            <RelativeList title={`${parentWord} của ${anchor.fullName}`}>
              {parentEdges.map((edge) => (
                <RelativeRow
                  key={edge.id}
                  person={byId.get(edge.fromPersonId)}
                  note={edge.parentKind === "ADOPTIVE" ? "Nuôi" : "Ruột"}
                />
              ))}
              <RelativeRow
                newPerson={newPerson}
                note={value.parentKind === "ADOPTIVE" ? "Nuôi" : "Ruột"}
              />
            </RelativeList>
          )}
        </div>
      )}
      {problem && value.kind !== "NONE" && (parents.length > 0 || value.anchorPersonId) && (
        <p role="alert" className="mt-3 mb-0 text-sm text-[#a33d32]">
          {problem}
        </p>
      )}
    </section>
  );
}
