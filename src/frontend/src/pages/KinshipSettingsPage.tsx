import type { KinshipChoice } from "@family-tree/shared-types";
import {
  DEFAULT_KINSHIP_PRESET,
  KINSHIP_PRESETS,
  KINSHIP_RULE_NAME_MAX_LENGTH,
  isKinshipPresetId,
  kinshipPreset,
  type KinshipKey,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { useMutation } from "@tanstack/react-query";
import { LayoutGrid, List, LoaderCircle, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { sideColumnClass, sideSectionTitleClass } from "../components/ui/SideNavRow";
import { conversationTime } from "../features/chatbot/chat-format";
import {
  chooseKinship,
  createKinshipRule,
  deleteKinshipRule,
  updateKinshipRule,
} from "../features/kinship/api";
import { KinshipDiagram } from "../features/kinship/KinshipDiagram";
import { KinshipSetList } from "../features/kinship/KinshipSetList";
import { TermTable } from "../features/kinship/TermTable";
import {
  useKinshipSettings,
  useStoreKinshipSettings,
} from "../features/kinship/useKinship";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

/** Các từ đang sửa của một bộ tự tạo, chưa lưu. */
type Draft = { ruleId: string; overrides: KinshipOverrides };

const sameChoice = (a: KinshipChoice, b: KinshipChoice) => a.type === b.type && a.id === b.id;
const sameOverrides = (a: KinshipOverrides, b: KinshipOverrides) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<KinshipKey>;
  return [...keys].every((key) => (a[key] ?? "").trim() === (b[key] ?? "").trim());
};
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

export function KinshipSettingsPage() {
  const notice = useNotifications();
  const settings = useKinshipSettings();
  const store = useStoreKinshipSettings();
  const [selected, setSelected] = useState<KinshipChoice | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [view, setView] = useState<"diagram" | "table">("diagram");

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
  const maxRules = data?.maxRules ?? 10;
  const canCreate = rules.length < maxRules;

  useEffect(() => {
    if (currentRule && draft?.ruleId !== currentRule.id)
      setDraft({ ruleId: currentRule.id, overrides: currentRule.overrides });
    if (!currentRule && draft) setDraft(null);
  }, [currentRule, draft]);

  const dirty = Boolean(
    draft &&
      currentRule &&
      draft.ruleId === currentRule.id &&
      !sameOverrides(draft.overrides, currentRule.overrides),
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
        setDraft({ ruleId: created.id, overrides: created.overrides });
      }
      notice.toast("Đã tạo bộ xưng hô", "success");
    },
    onError: (error) => notice.alert("Không tạo được bộ xưng hô", errorMessage(error)),
  });
  // Tự lưu: không đặt lại draft khi lưu xong, để chữ đang gõ dở không bị thay.
  // sent: bảng từ đã gửi gần nhất của từng bộ, để không gửi lại cùng một nội dung.
  const sent = useRef<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (value: Draft) => updateKinshipRule(value.ruleId, { overrides: value.overrides }),
    onSuccess: (result) => store(result),
    onError: (error, value) => {
      delete sent.current[value.ruleId];
      notice.toast(`Không lưu được bộ xưng hô: ${errorMessage(error)}`, "error");
    },
  });
  const unsent = (value: Draft | null): value is Draft =>
    Boolean(value) && sent.current[value!.ruleId] !== JSON.stringify(value!.overrides);
  const flush = (value: Draft) => {
    sent.current[value.ruleId] = JSON.stringify(value.overrides);
    return save.mutateAsync(value);
  };

  // Lưu sau khi ngừng gõ một chút.
  const pending = useRef<Draft | null>(null);
  useEffect(() => {
    if (!dirty || !unsent(draft)) {
      pending.current = null;
      return;
    }
    pending.current = draft;
    const timer = setTimeout(() => {
      pending.current = null;
      void flush(draft).catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
    // flush/unsent chỉ đọc ref và mutation, không cần làm phụ thuộc.
  }, [draft, dirty]);
  // Rời trang khi còn thay đổi chưa gửi thì gửi nốt.
  useEffect(
    () => () => {
      const value = pending.current;
      if (value)
        void updateKinshipRule(value.ruleId, { overrides: value.overrides }).then(store, () => undefined);
    },
    [store],
  );
  const flushPending = () => {
    const value = pending.current;
    pending.current = null;
    if (value) void flush(value).catch(() => undefined);
  };
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => updateKinshipRule(id, { name }),
    onSuccess: (result) => store(result),
    onError: (error) => notice.alert("Không đổi được tên", errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: deleteKinshipRule,
    onSuccess: (result, id) => {
      store(result);
      if (current.type === "rule" && current.id === id) {
        setSelected(null);
        setDraft(null);
      }
      notice.toast("Đã xóa bộ xưng hô", "success");
    },
    onError: (error) => notice.alert("Không xóa được bộ xưng hô", errorMessage(error)),
  });

  // Chuyển bộ khác thì lưu ngay các từ vừa sửa (chưa tới lượt tự lưu).
  const select = (choice: KinshipChoice) => {
    if (sameChoice(choice, current)) return;
    flushPending();
    setSelected(choice);
    setDraft(null);
  };

  // Áp dụng bộ đang sửa dở thì lưu trước rồi mới áp dụng.
  const apply = async (choice: KinshipChoice) => {
    if (dirty && draft && sameChoice(choice, current)) {
      pending.current = null;
      try {
        await flush(draft);
      } catch {
        return;
      }
    }
    choose.mutate(choice);
  };

  const copyOf = (name: string, source: KinshipOverrides) => {
    flushPending();
    create.mutate({
      name: `Bản sao của ${name}`.slice(0, KINSHIP_RULE_NAME_MAX_LENGTH),
      overrides: source,
    });
  };

  const confirmRemove = async (id: string) => {
    const target = rules.find((item) => item.id === id);
    if (!target) return;
    const inUse = data ? sameChoice(data.active, { type: "rule", id }) : false;
    const ok = await notice.confirm(
      "Xóa bộ xưng hô?",
      inUse
        ? `Bạn đang dùng "${target.name}". Xóa xong sẽ quay về bộ Bố / mẹ.`
        : `Bộ "${target.name}" sẽ bị xóa.`,
    );
    if (ok) remove.mutate(id);
  };

  const changeTerm = (key: KinshipKey, value: string | null) =>
    setDraft((currentDraft) => {
      if (!currentDraft) return currentDraft;
      const next = { ...currentDraft.overrides };
      if (value === null) delete next[key];
      else next[key] = value;
      return { ...currentDraft, overrides: next };
    });

  const title = currentRule ? currentRule.name : (preset?.name ?? "");
  const listBusy = create.isPending || remove.isPending;
  const copyLimit = `Tối đa ${maxRules} bộ tự tạo`;

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page text-ink">
      <PageBreadcrumbBar
        items={[{ label: "Cách xưng hô" }]}
        headerClassName="z-3 border-b border-border-default bg-surface-soft px-5"
      />

      {settings.isLoading ? (
        <p className="px-4 py-5 text-ink-muted lg:px-6">Đang tải cài đặt…</p>
      ) : settings.isError || !data ? (
        <div className="px-4 py-5 lg:px-6">
          <div className={`${surfaceCardClass} grid max-w-md gap-3 p-6`}>
            <p className="m-0">Không tải được cài đặt xưng hô.</p>
            <button type="button" className={compactSecondaryButtonClass} onClick={() => settings.refetch()}>
              Thử lại
            </button>
          </div>
        </div>
      ) : (
        <div className="grid items-start lg:grid-cols-[17rem_minmax(0,1fr)]">
          {/* grid-cols minmax(0,1fr): tên dài thì cắt bớt, không đẩy cột trái rộng ra. */}
          <aside aria-label="Bộ xưng hô" className={`${sideColumnClass} grid-cols-[minmax(0,1fr)]`}>
            <section aria-label="Bộ có sẵn">
              <h2 className={sideSectionTitleClass}>Bộ có sẵn</h2>
              <KinshipSetList
                items={KINSHIP_PRESETS.map((item) => ({
                  id: item.id,
                  name: item.name,
                  subtitle: item.description,
                  selected: sameChoice(current, { type: "preset", id: item.id }),
                  inUse: sameChoice(data.active, { type: "preset", id: item.id }),
                  editable: false,
                }))}
                canCopy={canCreate}
                copyDisabledReason={copyLimit}
                busy={listBusy}
                onSelect={(id) => {
                  if (isKinshipPresetId(id)) select({ type: "preset", id });
                }}
                onApply={(id) => {
                  if (isKinshipPresetId(id)) void apply({ type: "preset", id });
                }}
                onCopy={(id) => {
                  if (!isKinshipPresetId(id)) return;
                  const item = kinshipPreset(id);
                  copyOf(item.name, item.overrides);
                }}
              />
            </section>

            <section aria-label="Bộ tự tạo">
              <h2 className={sideSectionTitleClass}>
                Bộ tự tạo ({rules.length}/{maxRules})
              </h2>
              <KinshipSetList
                items={rules.map((item) => ({
                  id: item.id,
                  name: item.name,
                  subtitle: conversationTime(item.createdAt),
                  selected: sameChoice(current, { type: "rule", id: item.id }),
                  inUse: sameChoice(data.active, { type: "rule", id: item.id }),
                  editable: true,
                }))}
                canCopy={canCreate}
                copyDisabledReason={copyLimit}
                busy={listBusy}
                onSelect={(id) => select({ type: "rule", id })}
                onApply={(id) => void apply({ type: "rule", id })}
                onCopy={(id) => {
                  const item = rules.find((candidate) => candidate.id === id);
                  // Bộ đang sửa: chép cả các từ vừa gõ.
                  if (item) copyOf(item.name, draft?.ruleId === id ? draft.overrides : item.overrides);
                }}
                onRename={(id, name) =>
                  rename.mutateAsync({ id, name }).then(
                    () => true,
                    () => false,
                  )
                }
                onDelete={(id) => void confirmRemove(id)}
              />
              <button
                type="button"
                className={`${compactPrimaryButtonClass} mt-2 w-full`}
                disabled={!canCreate || create.isPending}
                title={canCreate ? undefined : copyLimit}
                onClick={() => create.mutate({ name: `Bộ xưng hô ${rules.length + 1}`, overrides: {} })}
              >
                <Plus size={15} /> Tạo bộ mới
              </button>
            </section>
          </aside>

          <div className="min-w-0 px-4 py-5 lg:px-6">
            <PageHeading title="Cách xưng hô" />
            <section className={`${surfaceCardClass} grid min-w-0 gap-4 p-4 md:p-5`}>
              <header className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="m-0 min-w-0 flex-1 truncate font-display text-xl font-semibold" title={title}>
                  {title}
                </h2>
                {save.isPending && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-ink-subtle" role="status">
                    <LoaderCircle size={13} className="animate-spin" /> Đang lưu…
                  </span>
                )}
              </header>

              <div role="tablist" aria-label="Cách hiển thị" className="inline-flex w-fit rounded-lg bg-surface-raised p-1">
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
                    onClick={() => setView(value)}
                  >
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>

              {view === "diagram" ? (
                <KinshipDiagram overrides={overrides} readOnly={readOnly} onChange={changeTerm} />
              ) : (
                <TermTable overrides={overrides} readOnly={readOnly} onChange={changeTerm} />
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
