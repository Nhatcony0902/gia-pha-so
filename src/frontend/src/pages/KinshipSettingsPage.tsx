import type { KinshipChoice, KinshipRuleView } from "@family-tree/shared-types";
import {
  DEFAULT_KINSHIP_PRESET,
  KINSHIP_CATALOG,
  KINSHIP_PRESETS,
  KINSHIP_RULE_NAME_MAX_LENGTH,
  KINSHIP_TERM_MAX_LENGTH,
  defaultKinshipTerm,
  kinshipPreset,
  type KinshipKey,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { useMutation } from "@tanstack/react-query";
import {
  Check,
  Copy,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import {
  chooseKinship,
  createKinshipRule,
  deleteKinshipRule,
  updateKinshipRule,
} from "../features/kinship/api";
import { KinshipDiagram } from "../features/kinship/KinshipDiagram";
import { TermTable } from "../features/kinship/TermTable";
import {
  useKinshipSettings,
  useStoreKinshipSettings,
} from "../features/kinship/useKinship";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  surfaceCardClass,
} from "../lib/ui-classes";

type Draft = { ruleId: string; name: string; overrides: KinshipOverrides };

const sameChoice = (a: KinshipChoice, b: KinshipChoice) => a.type === b.type && a.id === b.id;
const changedCount = (overrides: KinshipOverrides) => Object.keys(overrides).length;
const sameOverrides = (a: KinshipOverrides, b: KinshipOverrides) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<KinshipKey>;
  return [...keys].every((key) => (a[key] ?? "").trim() === (b[key] ?? "").trim());
};
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

function ChoiceItem({
  title,
  subtitle,
  active,
  selected,
  onSelect,
}: {
  title: string;
  subtitle: string;
  active: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={`grid w-full cursor-pointer gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-focus ${selected ? "border-focus bg-[#e8f0ec]" : "border-transparent bg-transparent hover:bg-surface-hover"}`}
    >
      <span className="flex items-center gap-2">
        <strong className="min-w-0 flex-1 truncate text-sm text-ink">{title}</strong>
        {active && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#dcefe3] px-2 py-0.5 text-[0.68rem] font-bold text-[#2f6b4b]">
            <Check size={12} /> Đang dùng
          </span>
        )}
      </span>
      <small className="truncate text-xs text-ink-subtle">{subtitle}</small>
    </button>
  );
}

/** Ô sửa nhanh một từ khi bấm vào sơ đồ. */
function QuickEdit({
  termKey,
  overrides,
  readOnly,
  onChange,
}: {
  termKey: KinshipKey | null;
  overrides: KinshipOverrides;
  readOnly: boolean;
  onChange: (key: KinshipKey, value: string | null) => void;
}) {
  if (!termKey)
    return (
      <p className="m-0 text-sm text-ink-subtle">
        {readOnly
          ? "Bấm một ô trên sơ đồ để xem quan hệ đó."
          : "Bấm một ô trên sơ đồ để sửa từ gọi của quan hệ đó. Ô viền vàng là từ đã đổi."}
      </p>
    );
  const value = overrides[termKey];
  const fallback = defaultKinshipTerm(overrides, termKey);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label htmlFor="kinship-quick-edit" className="text-sm font-bold text-ink-strong">
        {KINSHIP_CATALOG[termKey].description}
      </label>
      {readOnly ? (
        <span className="text-sm font-semibold text-ink">{value ?? fallback}</span>
      ) : (
        <>
          <input
            id="kinship-quick-edit"
            className={`${formInputClass} min-h-9 w-56 py-1.5 text-sm`}
            value={value ?? ""}
            placeholder={fallback}
            maxLength={KINSHIP_TERM_MAX_LENGTH}
            autoFocus
            onChange={(event) =>
              onChange(termKey, event.target.value === "" ? null : event.target.value)
            }
          />
          {value !== undefined && (
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => onChange(termKey, null)}
            >
              <RotateCcw size={14} /> Dùng từ mặc định
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function KinshipSettingsPage() {
  const notice = useNotifications();
  const settings = useKinshipSettings();
  const store = useStoreKinshipSettings();
  const [selected, setSelected] = useState<KinshipChoice | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [view, setView] = useState<"diagram" | "table">("diagram");
  const [selectedKey, setSelectedKey] = useState<KinshipKey | null>(null);
  const [focusKey, setFocusKey] = useState<KinshipKey | null>(null);

  const data = settings.data;
  const rules = data?.rules ?? [];
  const requested = selected ?? data?.active ?? { type: "preset", id: DEFAULT_KINSHIP_PRESET };
  const rule =
    requested.type === "rule" ? rules.find((item) => item.id === requested.id) : undefined;
  // Bộ đã chọn bị xóa ở nơi khác thì quay về bộ đang dùng.
  const current: KinshipChoice =
    requested.type === "rule" && !rule
      ? (data?.active ?? { type: "preset", id: DEFAULT_KINSHIP_PRESET })
      : requested;
  const currentRule =
    current.type === "rule" ? rules.find((item) => item.id === current.id) : undefined;
  const preset = current.type === "preset" ? kinshipPreset(current.id) : undefined;
  const readOnly = !currentRule;
  const canCreate = rules.length < (data?.maxRules ?? 10);

  useEffect(() => {
    if (currentRule && draft?.ruleId !== currentRule.id)
      setDraft({ ruleId: currentRule.id, name: currentRule.name, overrides: currentRule.overrides });
    if (!currentRule && draft) setDraft(null);
  }, [currentRule, draft]);

  const dirty = Boolean(
    draft &&
      currentRule &&
      draft.ruleId === currentRule.id &&
      (draft.name.trim() !== currentRule.name || !sameOverrides(draft.overrides, currentRule.overrides)),
  );
  const overrides: KinshipOverrides =
    (draft && currentRule && draft.ruleId === currentRule.id ? draft.overrides : undefined) ??
    preset?.overrides ??
    {};

  const choose = useMutation({
    mutationFn: chooseKinship,
    onSuccess: (result) => {
      store(result);
      notice.toast("Đã đổi cách xưng hô", "success");
    },
    onError: (error) => notice.alert("Không đổi được cách xưng hô", errorMessage(error)),
  });
  const create = useMutation({
    mutationFn: createKinshipRule,
    onSuccess: (result) => {
      store(result);
      const created = result.rules.at(-1);
      if (created) {
        setSelected({ type: "rule", id: created.id });
        setDraft({ ruleId: created.id, name: created.name, overrides: created.overrides });
      }
      notice.toast("Đã tạo bộ xưng hô", "success");
    },
    onError: (error) => notice.alert("Không tạo được bộ xưng hô", errorMessage(error)),
  });
  const save = useMutation({
    mutationFn: (value: Draft) =>
      updateKinshipRule(value.ruleId, { name: value.name, overrides: value.overrides }),
    onSuccess: (result, value) => {
      store(result);
      const saved = result.rules.find((item) => item.id === value.ruleId);
      if (saved) setDraft({ ruleId: saved.id, name: saved.name, overrides: saved.overrides });
      notice.toast("Đã lưu bộ xưng hô", "success");
    },
    onError: (error) => notice.alert("Không lưu được bộ xưng hô", errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: deleteKinshipRule,
    onSuccess: (result) => {
      store(result);
      setSelected(null);
      setDraft(null);
      notice.toast("Đã xóa bộ xưng hô", "success");
    },
    onError: (error) => notice.alert("Không xóa được bộ xưng hô", errorMessage(error)),
  });

  const leaveDraft = async () =>
    !dirty ||
    (await notice.confirm("Bỏ thay đổi chưa lưu?", "Các từ bạn vừa sửa trong bộ này sẽ không được lưu."));

  const select = async (choice: KinshipChoice) => {
    if (sameChoice(choice, current) || !(await leaveDraft())) return;
    setSelected(choice);
    setDraft(null);
    setSelectedKey(null);
  };

  const copyOf = async (name: string, source: KinshipOverrides) => {
    if (!(await leaveDraft())) return;
    create.mutate({
      name: `Bản sao của ${name}`.slice(0, KINSHIP_RULE_NAME_MAX_LENGTH),
      overrides: source,
    });
  };

  const changeTerm = (key: KinshipKey, value: string | null) =>
    setDraft((currentDraft) => {
      if (!currentDraft) return currentDraft;
      const next = { ...currentDraft.overrides };
      if (value === null) delete next[key];
      else next[key] = value;
      return { ...currentDraft, overrides: next };
    });

  const subtitleOf = (item: KinshipRuleView) =>
    changedCount(item.overrides)
      ? `Đổi ${changedCount(item.overrides)} từ so với chuẩn`
      : "Giống bộ Bố / mẹ";
  const title = currentRule ? currentRule.name : (preset?.name ?? "");
  const isActive = data ? sameChoice(data.active, current) : false;
  const sample = useMemo(
    () =>
      (["FATHER", "MOTHER", "FATHER_YOUNGER_BROTHER", "MOTHER_YOUNGER_BROTHER", "MOTHER_YOUNGER_SISTER_HUSBAND"] as KinshipKey[])
        .map((key) => overrides[key] ?? defaultKinshipTerm(overrides, key))
        .join(", "),
    [overrides],
  );

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[{ label: "Cách xưng hô" }]}
        headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-5 md:-mx-8"
      />
      <PageHeading title="Cách xưng hô" eyebrow="CÀI ĐẶT TÀI KHOẢN" className="mb-2" />
      <p className="mt-0 mb-5 max-w-3xl text-sm leading-6 text-ink-muted">
        Chọn bộ từ dùng để gọi người thân. Bộ đang dùng áp dụng cho toàn bộ trang web của bạn: nhãn trên cây
        gia phả, hồ sơ, danh sách quan hệ, chatbot và cuốn gia phả bạn xuất. Cách xưng hô tính từ hồ sơ của
        bạn trong từng gia phả, và chỉ ảnh hưởng tới tài khoản của bạn.
      </p>

      {settings.isLoading ? (
        <p className="text-ink-muted">Đang tải cài đặt…</p>
      ) : settings.isError || !data ? (
        <div className={`${surfaceCardClass} grid max-w-md gap-3 p-6`}>
          <p className="m-0">Không tải được cài đặt xưng hô.</p>
          <button type="button" className={compactSecondaryButtonClass} onClick={() => settings.refetch()}>
            Thử lại
          </button>
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <aside className={`${surfaceCardClass} grid gap-4 p-3 lg:sticky lg:top-[calc(var(--app-header-h)+1rem)]`}>
            <section className="grid gap-1">
              <h2 className="m-0 px-2 pt-1 text-xs font-bold tracking-[0.1em] text-ink-label uppercase">
                Bộ có sẵn
              </h2>
              {KINSHIP_PRESETS.map((item) => (
                <ChoiceItem
                  key={item.id}
                  title={item.name}
                  subtitle={item.description}
                  active={sameChoice(data.active, { type: "preset", id: item.id })}
                  selected={sameChoice(current, { type: "preset", id: item.id })}
                  onSelect={() => void select({ type: "preset", id: item.id })}
                />
              ))}
            </section>
            <section className="grid gap-1 border-t border-border-default pt-3">
              <div className="flex items-center justify-between gap-2 px-2">
                <h2 className="m-0 text-xs font-bold tracking-[0.1em] text-ink-label uppercase">
                  Bộ tự tạo ({rules.length}/{data.maxRules})
                </h2>
              </div>
              {rules.map((item) => (
                <ChoiceItem
                  key={item.id}
                  title={item.name}
                  subtitle={subtitleOf(item)}
                  active={sameChoice(data.active, { type: "rule", id: item.id })}
                  selected={sameChoice(current, { type: "rule", id: item.id })}
                  onSelect={() => void select({ type: "rule", id: item.id })}
                />
              ))}
              {!rules.length && (
                <p className="m-0 px-2 py-1 text-xs leading-5 text-ink-subtle">
                  Chưa có bộ nào. Tạo bộ mới hoặc tạo bản sao từ một bộ có sẵn rồi sửa từng từ.
                </p>
              )}
              <button
                type="button"
                className={`${compactSecondaryButtonClass} mt-1`}
                disabled={!canCreate || create.isPending}
                title={canCreate ? undefined : `Tối đa ${data.maxRules} bộ tự tạo`}
                onClick={async () => {
                  if (await leaveDraft())
                    create.mutate({ name: `Bộ xưng hô ${rules.length + 1}`, overrides: {} });
                }}
              >
                <Plus size={15} /> Tạo bộ mới
              </button>
            </section>
          </aside>

          <section className={`${surfaceCardClass} grid min-w-0 gap-4 p-4 md:p-5`}>
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="grid min-w-0 flex-1 gap-1">
                {currentRule && draft ? (
                  <label className="grid gap-1 text-xs font-bold text-ink-label">
                    Tên bộ xưng hô
                    <input
                      className={`${formInputClass} min-h-10 max-w-md py-2 text-base font-semibold`}
                      value={draft.name}
                      maxLength={KINSHIP_RULE_NAME_MAX_LENGTH}
                      onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    />
                  </label>
                ) : (
                  <h2 className="m-0 font-display text-xl font-semibold">{title}</h2>
                )}
                <p className="m-0 text-xs text-ink-subtle">
                  {readOnly
                    ? "Bộ có sẵn, không sửa được. Tạo bản sao để tự đặt từng từ."
                    : "Ô để trống dùng từ mặc định (hiện mờ). Bấm Lưu để áp dụng thay đổi."}{" "}
                  Ví dụ: {sample}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isActive && (
                  <button
                    type="button"
                    className={compactPrimaryButtonClass}
                    disabled={choose.isPending || dirty}
                    title={dirty ? "Lưu thay đổi trước khi dùng bộ này" : undefined}
                    onClick={() => choose.mutate(current)}
                  >
                    <Check size={15} /> Dùng bộ này
                  </button>
                )}
                {dirty && draft && (
                  <>
                    <button
                      type="button"
                      className={compactSecondaryButtonClass}
                      onClick={() =>
                        currentRule &&
                        setDraft({
                          ruleId: currentRule.id,
                          name: currentRule.name,
                          overrides: currentRule.overrides,
                        })
                      }
                    >
                      <Undo2 size={15} /> Hủy thay đổi
                    </button>
                    <button
                      type="button"
                      className={compactPrimaryButtonClass}
                      disabled={save.isPending || !draft.name.trim()}
                      onClick={() => save.mutate(draft)}
                    >
                      <Save size={15} /> {save.isPending ? "Đang lưu…" : "Lưu"}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={!canCreate || create.isPending}
                  title={canCreate ? undefined : `Tối đa ${data.maxRules} bộ tự tạo`}
                  onClick={() => void copyOf(title, overrides)}
                >
                  <Copy size={15} /> {readOnly ? "Tạo bản sao để sửa" : "Nhân bản"}
                </button>
                {currentRule && (
                  <button
                    type="button"
                    className={compactDangerButtonClass}
                    disabled={remove.isPending}
                    onClick={async () => {
                      if (
                        await notice.confirm(
                          "Xóa bộ xưng hô?",
                          isActive
                            ? `Bạn đang dùng "${currentRule.name}". Xóa xong sẽ quay về bộ Bố / mẹ.`
                            : `Bộ "${currentRule.name}" sẽ bị xóa.`,
                        )
                      )
                        remove.mutate(currentRule.id);
                    }}
                  >
                    <Trash2 size={15} /> Xóa
                  </button>
                )}
              </div>
            </header>

            <div className="flex flex-wrap items-center gap-2 border-y border-border-default py-3">
              <div role="tablist" aria-label="Cách hiển thị" className="inline-flex rounded-lg bg-surface-raised p-1">
                {(
                  [
                    ["diagram", "Sơ đồ mẫu", LayoutGrid],
                    ["table", "Bảng thuật ngữ", List],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={view === value}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-sm font-semibold ${view === value ? "bg-white text-ink shadow-sm" : "bg-transparent text-ink-muted hover:text-ink"}`}
                    onClick={() => {
                      setView(value);
                      if (value === "table") setFocusKey(selectedKey);
                    }}
                  >
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>
            </div>

            {view === "diagram" ? (
              <>
                <div className="min-h-10 rounded-lg bg-[#f3f7f5] px-3 py-2">
                  <QuickEdit
                    termKey={selectedKey}
                    overrides={overrides}
                    readOnly={readOnly}
                    onChange={changeTerm}
                  />
                </div>
                <KinshipDiagram overrides={overrides} selectedKey={selectedKey} onSelect={setSelectedKey} />
              </>
            ) : (
              <TermTable overrides={overrides} readOnly={readOnly} focusKey={focusKey} onChange={changeTerm} />
            )}
          </section>
        </div>
      )}
    </main>
  );
}
