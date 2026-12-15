import type { AiExtractResponse, DraftMutationResponse, Gender, PersonNode } from "@family-tree/shared-types";
import { formatPartialDate } from "@family-tree/shared-types/person";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, LoaderCircle, Plus, RotateCcw, Save, TriangleAlert, UserRound, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { PersonPicker } from "../../components/ui/PersonPicker";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formSelectClass,
} from "../../lib/ui-classes";
import { getTreeGraph } from "../family-tree/api";
import { draftImport } from "../drafts/api";
import { EDIT_LOCK_MESSAGE, refreshDraft, useEditLock } from "../drafts/view";
import { RuleWarningsDeclined, ruleErrorText, withRuleWarnings } from "../rules/rule-warnings";
import { CONFIDENCE_LABEL } from "./extract-file";
import {
  addRelationship,
  buildImportRequest,
  draftFromExtraction,
  draftProblems,
  importCounts,
  relationshipState,
  type DateDraft,
  type DraftPerson,
  type DraftRelationship,
  type ImportDraft,
} from "./import-draft";

const GENDER_LABEL: Record<Gender, string> = { MALE: "Nam", FEMALE: "Nữ", OTHER: "Khác" };
const confidenceTone = {
  high: "bg-[#e4f4ea] text-[#2f6b45]",
  medium: "bg-[#fdf6e8] text-[#6d4c17]",
  low: "bg-[#fdecea] text-[#a33d32]",
} as const;
const smallInput = `${formInputClass} min-h-9 py-1.5 text-sm`;
const smallSelect = `${formSelectClass} min-h-9 py-1.5 text-sm`;
const fieldLabel = "grid gap-1 text-xs font-bold text-ink-label";

/**
 * Xem lại kết quả AI đọc rồi lưu vào gia phả (Task 22): sửa thông tin, chọn tạo mới hay dùng hồ sơ có
 * sẵn, chọn quan hệ, thêm quan hệ bằng tay. Lưu tất cả trong một lần, có lỗi thì không lưu gì.
 */
export function ImportReview({
  treeId,
  result,
  onSaved,
  onRestart,
}: {
  treeId: string;
  result: AiExtractResponse;
  onSaved: (response: DraftMutationResponse) => void;
  onRestart: () => void;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const editLock = useEditLock(treeId);
  const graph = useQuery({ queryKey: ["tree-graph", treeId], queryFn: () => getTreeGraph(treeId) });
  const nodes = useMemo(() => graph.data?.nodes ?? [], [graph.data]);
  const edges = graph.data?.edges ?? [];
  const [draft, setDraft] = useState<ImportDraft>(() => draftFromExtraction(result));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const problems = draftProblems(draft, edges);
  const counts = importCounts(draft, edges);
  const documentPersons = draft.persons.filter((person) => person.source === "document");
  const nameOfRef = (ref: string) => draft.persons.find((person) => person.ref === ref)?.fullName || ref;

  const updatePerson = (ref: string, patch: Partial<DraftPerson>) => {
    setSaveError(null);
    setDraft((current) => ({
      ...current,
      persons: current.persons.map((person) => (person.ref === ref ? { ...person, ...patch } : person)),
    }));
  };
  const updateRelationship = (key: string, patch: Partial<DraftRelationship> | null) => {
    setSaveError(null);
    setDraft((current) => ({
      ...current,
      relationships: patch
        ? current.relationships.map((relationship) =>
            relationship.key === key ? { ...relationship, ...patch } : relationship,
          )
        : current.relationships.filter((relationship) => relationship.key !== key),
    }));
  };

  const save = async () => {
    if (problems.length || saving) return;
    if (editLock.locked) {
      setSaveError(EDIT_LOCK_MESSAGE);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const request = buildImportRequest(draft, edges);
      const response = await withRuleWarnings(notice.confirm, (acceptWarnings) =>
        draftImport(treeId, { ...request, acceptWarnings }),
      );
      await refreshDraft(client, treeId);
      onSaved(response);
    } catch (error) {
      if (!(error instanceof RuleWarningsDeclined)) setSaveError(ruleErrorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4">
      <p className="m-0 rounded-lg bg-surface px-3 py-2 text-ink-soft">{result.summary}</p>
      {result.warnings.length > 0 && (
        <div className="grid gap-1 rounded-lg border border-[#e2c58f] bg-[#fdf6e8] px-3 py-2 text-[#6d4c17]">
          <span className="inline-flex items-center gap-1.5 font-bold">
            <TriangleAlert size={15} /> Cần kiểm tra
          </span>
          <ul className="m-0 grid gap-0.5 pl-5">
            {result.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {documentPersons.length === 0 ? (
        <p className="m-0 text-ink-muted">AI không đọc được người nào trong tài liệu này.</p>
      ) : (
        <section className="grid gap-2">
          <h3 className="m-0 font-display text-base font-semibold">Người đọc được ({documentPersons.length})</h3>
          <p className="m-0 text-xs text-ink-muted">
            Sửa lại cho đúng tài liệu gốc. "Dùng hồ sơ có sẵn" chỉ nối quan hệ, không sửa hồ sơ đó.
          </p>
          {documentPersons.map((person) => (
            <PersonCard
              key={person.ref}
              treeId={treeId}
              person={person}
              nodes={nodes}
              problems={problems.filter((problem) => problem.ref === person.ref).map((problem) => problem.message)}
              onChange={(patch) => updatePerson(person.ref, patch)}
            />
          ))}
        </section>
      )}

      <section className="grid gap-2">
        <h3 className="m-0 font-display text-base font-semibold">Quan hệ ({draft.relationships.length})</h3>
        {draft.relationships.length === 0 && (
          <p className="m-0 text-xs text-ink-muted">Chưa có quan hệ nào. Bạn thêm ở dưới để nối người mới vào cây.</p>
        )}
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {draft.relationships.map((relationship) => (
            <RelationshipRow
              key={relationship.key}
              relationship={relationship}
              state={relationshipState(draft, relationship, edges)}
              nameOf={nameOfRef}
              problem={problems.find((problem) => problem.key === relationship.key)?.message}
              onChange={(patch) => updateRelationship(relationship.key, patch)}
            />
          ))}
        </ul>
        <AddRelationshipForm
          draft={draft}
          nodes={nodes}
          onAdd={(relationship) => {
            setSaveError(null);
            setDraft((current) =>
              addRelationship(current, relationship, new Map(nodes.map((node) => [node.id, node.fullName]))),
            );
          }}
        />
      </section>

      {problems.some((problem) => !problem.ref && !problem.key) && (
        <p className="m-0 text-sm text-ink-muted">{problems.find((problem) => !problem.ref && !problem.key)!.message}</p>
      )}
      {saveError && (
        <p
          role="alert"
          className="m-0 inline-flex items-start gap-2 rounded-lg border border-[#e5b5ad] bg-[#fff8f6] px-3 py-2 whitespace-pre-line text-[#8a3328]"
        >
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          <span>
            Chưa lưu gì vào gia phả. {saveError}
          </span>
        </p>
      )}

      <footer className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-2 border-t border-border-default bg-surface-soft px-1 pt-3">
        <span className="text-xs text-ink-muted">
          Sẽ tạo {counts.created} người, dùng {counts.linked} hồ sơ có sẵn, thêm {counts.relationships} quan hệ ·
          Còn {result.remainingToday} lượt hỏi AI hôm nay
        </span>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={compactSecondaryButtonClass} onClick={onRestart} disabled={saving}>
            <RotateCcw size={15} /> Đọc file khác
          </button>
          <button
            type="button"
            className={compactPrimaryButtonClass}
            disabled={problems.length > 0 || saving || graph.isLoading}
            title={problems.length ? problems.map((problem) => problem.message).join("\n") : undefined}
            onClick={() => void save()}
          >
            {saving ? <LoaderCircle size={15} className="animate-spin" /> : <Save size={15} />}
            {saving ? "Đang lưu…" : "Lưu vào gia phả"}
          </button>
        </div>
      </footer>
    </div>
  );
}

function PersonCard({
  treeId,
  person,
  nodes,
  problems,
  onChange,
}: {
  treeId: string;
  person: DraftPerson;
  nodes: PersonNode[];
  problems: string[];
  onChange: (patch: Partial<DraftPerson>) => void;
}) {
  const [details, setDetails] = useState(false);
  const extracted = person.extracted;
  const chosen = nodes.find((node) => node.id === person.existingPersonId);
  const hints = [
    extracted?.generation ? `Đời thứ ${extracted.generation} (theo tài liệu)` : null,
    extracted?.notes ? `Ghi chú của AI: ${extracted.notes}` : null,
  ].filter(Boolean);
  return (
    <article
      className={`grid gap-3 rounded-xl border p-3 ${person.include ? "border-border-default bg-surface" : "border-dashed border-border-default bg-transparent opacity-70"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-sm font-semibold">
          <input
            type="checkbox"
            checked={person.include}
            onChange={(event) => onChange({ include: event.target.checked })}
          />
          Nhập
        </label>
        <input
          aria-label="Họ tên"
          className={`${smallInput} min-w-48 flex-1 font-semibold`}
          value={person.mode === "existing" && chosen ? chosen.fullName : person.fullName}
          disabled={!person.include || person.mode === "existing"}
          maxLength={200}
          onChange={(event) => onChange({ fullName: event.target.value })}
        />
        {extracted && (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap ${confidenceTone[extracted.confidence]}`}
            title="AI đọc chỗ này rõ đến đâu"
          >
            {CONFIDENCE_LABEL[extracted.confidence]}
          </span>
        )}
      </div>
      {extracted?.sourceText && (
        <p className="m-0 text-xs text-ink-muted italic" title="Chữ gốc trong tài liệu">
          “{extracted.sourceText}”
        </p>
      )}

      {person.include && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm" role="radiogroup" aria-label="Lưu thành">
            <span className="text-xs font-bold text-ink-label">Lưu thành</span>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="radio"
                name={`mode-${person.ref}`}
                checked={person.mode === "new"}
                onChange={() => onChange({ mode: "new" })}
              />
              Tạo mới
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="radio"
                name={`mode-${person.ref}`}
                checked={person.mode === "existing"}
                onChange={() => onChange({ mode: "existing" })}
              />
              Dùng hồ sơ có sẵn
            </label>
          </div>

          {person.mode === "existing" ? (
            <div className="grid gap-2">
              {extracted && extracted.matches.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-ink-muted">Có thể trùng:</span>
                  {extracted.matches.map((match) => (
                    <button
                      key={match.personId}
                      type="button"
                      onClick={() => onChange({ existingPersonId: match.personId })}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${person.existingPersonId === match.personId ? "border-focus bg-surface-hover text-ink" : "border-border-control bg-surface text-ink-soft"}`}
                    >
                      <UserRound size={12} /> {match.name}
                      {match.born ? ` (${match.born})` : ""}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-60 flex-1">
                  <PersonPicker
                    persons={nodes}
                    value={person.existingPersonId ?? ""}
                    onChange={(personId) => onChange({ existingPersonId: personId || null })}
                    label={`Hồ sơ có sẵn cho ${person.fullName}`}
                    placeholder="Tìm người trong cây"
                  />
                </div>
                {person.existingPersonId && (
                  <Link
                    to={`/trees/${treeId}/persons/${person.existingPersonId}`}
                    target="_blank"
                    className="text-xs font-semibold"
                  >
                    Mở hồ sơ ở thẻ mới
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className={fieldLabel}>
                  Giới tính
                  <select
                    className={`${smallSelect} w-28`}
                    value={person.gender}
                    onChange={(event) => onChange({ gender: event.target.value as Gender | "" })}
                  >
                    <option value="">Chọn…</option>
                    {(Object.keys(GENDER_LABEL) as Gender[]).map((gender) => (
                      <option key={gender} value={gender}>
                        {GENDER_LABEL[gender]}
                      </option>
                    ))}
                  </select>
                </label>
                <DateInputs label="Ngày sinh (dương lịch)" value={person.birth} onChange={(birth) => onChange({ birth })} />
                <label className="inline-flex min-h-9 items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={person.deceased}
                    onChange={(event) => onChange({ deceased: event.target.checked })}
                  />
                  Đã mất
                </label>
                {person.deceased && (
                  <>
                    <DateInputs
                      label="Ngày mất"
                      value={person.death}
                      onChange={(date) => onChange({ death: { ...person.death, ...date } })}
                    />
                    <label className={fieldLabel}>
                      Lịch
                      <select
                        className={`${smallSelect} w-32`}
                        value={person.death.calendar}
                        onChange={(event) =>
                          onChange({ death: { ...person.death, calendar: event.target.value as "LUNAR" | "SOLAR" } })
                        }
                      >
                        <option value="LUNAR">Âm lịch</option>
                        <option value="SOLAR">Dương lịch</option>
                      </select>
                    </label>
                  </>
                )}
              </div>
              {person.birthNote && <p className="m-0 text-xs text-[#6d4c17]">{person.birthNote}</p>}
              <button
                type="button"
                className="inline-flex w-fit cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-semibold text-accent-deep"
                onClick={() => setDetails((open) => !open)}
                aria-expanded={details}
              >
                {details ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Nơi sinh, quê quán, nghề nghiệp…
              </button>
              {details && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ["birthPlace", "Nơi sinh"],
                      ["hometown", "Quê quán"],
                      ["occupation", "Nghề nghiệp"],
                      ["title", "Chức danh"],
                      ...(person.deceased ? ([["burialPlace", "Nơi an táng"]] as const) : []),
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className={fieldLabel}>
                      {label}
                      <input
                        className={smallInput}
                        value={person[key]}
                        maxLength={500}
                        onChange={(event) => onChange({ [key]: event.target.value })}
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          {hints.length > 0 && <p className="m-0 text-xs text-ink-muted">{hints.join(" · ")}</p>}
          {problems.map((problem) => (
            <p key={problem} className="m-0 text-xs font-semibold text-[#a33d32]">
              {problem}
            </p>
          ))}
        </>
      )}
    </article>
  );
}

function DateInputs({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DateDraft;
  onChange: (value: DateDraft) => void;
}) {
  const part = (key: keyof DateDraft, placeholder: string, width: string) => (
    <input
      aria-label={`${label}: ${placeholder.toLowerCase()}`}
      className={`${smallInput} ${width} text-center`}
      inputMode="numeric"
      placeholder={placeholder}
      value={value[key]}
      maxLength={key === "year" ? 4 : 2}
      onChange={(event) => onChange({ ...value, [key]: event.target.value.replace(/\D/g, "") })}
    />
  );
  return (
    <fieldset className="m-0 grid gap-1 border-0 p-0">
      <legend className="mb-1 p-0 text-xs font-bold text-ink-label">{label}</legend>
      <div className="flex gap-1">
        {part("day", "Ngày", "w-14")}
        {part("month", "Tháng", "w-16")}
        {part("year", "Năm", "w-20")}
      </div>
    </fieldset>
  );
}

function RelationshipRow({
  relationship,
  state,
  nameOf,
  problem,
  onChange,
}: {
  relationship: DraftRelationship;
  state: ReturnType<typeof relationshipState>;
  nameOf: (ref: string) => string;
  problem: string | undefined;
  onChange: (patch: Partial<DraftRelationship> | null) => void;
}) {
  const blocked = state.kind === "person-excluded" || state.kind === "exists";
  const from = nameOf(relationship.fromRef);
  const to = nameOf(relationship.toRef);
  return (
    <li className={`grid gap-1 rounded-lg border border-border-default px-3 py-2 ${blocked ? "opacity-70" : "bg-surface"}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input
          type="checkbox"
          aria-label="Lưu quan hệ này"
          checked={!blocked && relationship.include}
          disabled={blocked}
          onChange={(event) => onChange({ include: event.target.checked })}
        />
        <span className="min-w-0 flex-1 text-ink-soft">
          {relationship.type === "SPOUSE" ? (
            <>
              <b className="text-ink">{from}</b> và <b className="text-ink">{to}</b> là vợ chồng
            </>
          ) : (
            <>
              <b className="text-ink">{from}</b> là bố/mẹ của <b className="text-ink">{to}</b>
            </>
          )}
        </span>
        {relationship.type === "PARENT_CHILD" && !blocked && (
          <>
            <select
              aria-label="Loại bố/mẹ"
              className={`${smallSelect} w-24`}
              value={relationship.parentKind}
              onChange={(event) => onChange({ parentKind: event.target.value as DraftRelationship["parentKind"] })}
            >
              <option value="BIOLOGICAL">Ruột</option>
              <option value="ADOPTIVE">Nuôi</option>
            </select>
            <input
              aria-label="Con thứ mấy"
              className={`${smallInput} w-24 text-center`}
              inputMode="numeric"
              placeholder="Con thứ"
              value={relationship.birthOrder}
              maxLength={3}
              onChange={(event) => onChange({ birthOrder: event.target.value.replace(/\D/g, "") })}
            />
          </>
        )}
        {relationship.confidence === "low" && !blocked && (
          <span className="text-xs font-bold text-[#a33d32]">cần kiểm tra</span>
        )}
        {relationship.confidence === null && (
          <button
            type="button"
            aria-label="Bỏ quan hệ thêm tay"
            className="grid size-7 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-muted hover:bg-surface-hover"
            onClick={() => onChange(null)}
          >
            <X size={14} />
          </button>
        )}
      </div>
      {state.kind === "exists" && <span className="text-xs text-ink-muted">Đã có trong cây, bỏ qua.</span>}
      {state.kind === "person-excluded" && (
        <span className="text-xs text-ink-muted">Bỏ qua vì không nhập {state.name}.</span>
      )}
      {problem && <span className="text-xs font-semibold text-[#a33d32]">{problem}</span>}
    </li>
  );
}

const born = (node: PersonNode) => (node.birthDate ? ` (${formatPartialDate(node.birthDate)})` : "");

function AddRelationshipForm({
  draft,
  nodes,
  onAdd,
}: {
  draft: ImportDraft;
  nodes: PersonNode[];
  onAdd: (relationship: Pick<DraftRelationship, "type" | "fromRef" | "toRef">) => void;
}) {
  const [first, setFirst] = useState("");
  const [kind, setKind] = useState<"PARENT_OF" | "CHILD_OF" | "SPOUSE_OF">("PARENT_OF");
  const [second, setSecond] = useState("");
  const documentPersons = draft.persons.filter((person) => person.source === "document" && person.include);
  const sortedNodes = useMemo(
    () => [...nodes].sort((a, b) => a.fullName.localeCompare(b.fullName, "vi")),
    [nodes],
  );
  const options = (
    <>
      <option value="">Chọn người…</option>
      <optgroup label="Trong tài liệu">
        {documentPersons.map((person) => (
          <option key={person.ref} value={person.ref}>
            {person.fullName || person.ref}
          </option>
        ))}
      </optgroup>
      <optgroup label="Trong cây">
        {sortedNodes.map((node) => (
          <option key={node.id} value={`tree:${node.id}`}>
            {node.fullName}
            {born(node)}
          </option>
        ))}
      </optgroup>
    </>
  );
  const canAdd = first && second && first !== second && (!first.startsWith("tree:") || !second.startsWith("tree:"));
  return (
    <div className="grid gap-1.5 rounded-lg border border-dashed border-border-control p-3">
      <span className="text-xs font-bold text-ink-label">Thêm quan hệ (ví dụ nối người mới với một người đã có trong cây)</span>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Người thứ nhất" className={`${smallSelect} min-w-44 flex-1`} value={first} onChange={(event) => setFirst(event.target.value)}>
          {options}
        </select>
        <select aria-label="Quan hệ" className={`${smallSelect} w-40`} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
          <option value="PARENT_OF">là bố/mẹ của</option>
          <option value="CHILD_OF">là con của</option>
          <option value="SPOUSE_OF">là vợ/chồng của</option>
        </select>
        <select aria-label="Người thứ hai" className={`${smallSelect} min-w-44 flex-1`} value={second} onChange={(event) => setSecond(event.target.value)}>
          {options}
        </select>
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={!canAdd}
          title={canAdd ? undefined : "Chọn hai người khác nhau, ít nhất một người trong tài liệu"}
          onClick={() => {
            onAdd(
              kind === "SPOUSE_OF"
                ? { type: "SPOUSE", fromRef: first, toRef: second }
                : kind === "PARENT_OF"
                  ? { type: "PARENT_CHILD", fromRef: first, toRef: second }
                  : { type: "PARENT_CHILD", fromRef: second, toRef: first },
            );
            setFirst("");
            setSecond("");
          }}
        >
          <Plus size={15} /> Thêm
        </button>
      </div>
    </div>
  );
}
