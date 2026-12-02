import type { RuleViolationView } from "@family-tree/shared-types";
import {
  CONFIGURABLE_RULES,
  DEFAULT_RULE_PARAMS,
  FIXED_RULES,
  RULE_PARAM_META,
  RULES,
  ruleDescription,
  ruleLevel,
  ruleLevelLabel,
  ruleParams,
  ruleSettingsError,
  type ConfigurableRuleCode,
  type RuleLevel,
  type RuleParams,
  type RuleSettings,
} from "@family-tree/shared-types/rules";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRight,
  CircleCheck,
  CircleOff,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { getTreeRules, saveTreeRules } from "../features/rules/api";
import { ApiError } from "../lib/api/client";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

type RuleCode = ConfigurableRuleCode;
type ParamKey = keyof RuleParams;

/** Bản đang sửa: mức của mọi quy tắc và tham số dạng chuỗi như người dùng gõ. */
type Draft = { levels: Record<RuleCode, RuleLevel>; params: Record<ParamKey, string> };

const PARAM_KEYS = Object.keys(DEFAULT_RULE_PARAMS) as ParamKey[];
const LEVELS: RuleLevel[] = ["ENFORCE", "WARN", "OFF"];
const cardTitleClass = "m-0 flex items-center gap-2 font-display text-xl font-semibold";
/** Ô số nằm trong câu: chỉ có gạch dưới, cao bằng dòng chữ để không làm dòng cao thêm. */
const underlineInputClass =
  "h-6 w-14 rounded-none border-0 border-b-2 bg-transparent p-0 text-center text-base leading-6 font-semibold text-ink outline-none transition-colors [appearance:textfield] disabled:cursor-not-allowed disabled:border-dashed disabled:text-neutral-850 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

const levelStyle: Record<RuleLevel, { icon: typeof CircleCheck; active: string; hint: string }> = {
  ENFORCE: {
    icon: CircleCheck,
    active: "border-[#9fc7b4] bg-[#e6f3ec] text-[#2f6b4f]",
    hint: "Không lưu được dữ liệu vi phạm quy tắc",
  },
  WARN: {
    icon: TriangleAlert,
    active: "border-[#e7c98f] bg-[#fff4e0] text-[#8a5a1c]",
    hint: "Hỏi lại khi dữ liệu vi phạm, người sửa vẫn lưu được",
  },
  OFF: {
    icon: CircleOff,
    active: "border-neutral-450 bg-neutral-150 text-ink-soft",
    hint: "Không kiểm tra quy tắc này",
  },
};

const toDraft = (settings: RuleSettings): Draft => {
  const params = ruleParams(settings);
  return {
    levels: Object.fromEntries(
      CONFIGURABLE_RULES.map((code) => [code, ruleLevel(settings, code)]),
    ) as Record<RuleCode, RuleLevel>,
    params: Object.fromEntries(PARAM_KEYS.map((key) => [key, String(params[key])])) as Record<
      ParamKey,
      string
    >,
  };
};

const defaultDraft = () => toDraft({ levels: {}, params: {} });

/** Cài đặt gửi lên: chỉ phần khác mặc định. Tham số gõ sai để nguyên để máy chủ/biểu mẫu báo lỗi. */
function fromDraft(draft: Draft): RuleSettings {
  const levels: RuleSettings["levels"] = {};
  for (const code of CONFIGURABLE_RULES)
    if (draft.levels[code] !== RULES[code].defaultLevel) levels[code] = draft.levels[code];
  const params: RuleSettings["params"] = {};
  for (const key of PARAM_KEYS) {
    const value = Number(draft.params[key].trim());
    if (draft.params[key].trim() === "" || value !== DEFAULT_RULE_PARAMS[key]) params[key] = value;
  }
  return { levels, params };
}

const sameDraft = (a: Draft, b: Draft) => JSON.stringify(fromDraft(a)) === JSON.stringify(fromDraft(b));

/** Lỗi của một ô tham số, hoặc null. */
function paramError(key: ParamKey, text: string) {
  const meta = RULE_PARAM_META[key];
  const value = Number(text.trim());
  if (!text.trim() || !Number.isInteger(value) || value < meta.min || value > meta.max)
    return `Nhập số nguyên từ ${meta.min} đến ${meta.max} ${meta.unit}`;
  return null;
}

/** Ba nút Áp dụng / Cảnh báo / Tắt của một quy tắc. */
function LevelPicker({
  value,
  disabled,
  onChange,
  label,
}: {
  value: RuleLevel;
  disabled: boolean;
  onChange: (level: RuleLevel) => void;
  label: string;
}) {
  return (
    <span role="radiogroup" aria-label={label} className="inline-flex shrink-0 gap-1">
      {LEVELS.map((level) => {
        const { icon: Icon, active, hint } = levelStyle[level];
        const selected = value === level;
        return (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={selected}
            title={hint}
            disabled={disabled}
            onClick={() => onChange(level)}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm font-bold disabled:cursor-default ${selected ? active : "border-transparent bg-transparent text-ink-subtle hover:not-disabled:bg-surface-hover"} ${disabled && !selected ? "opacity-50" : ""}`}
          >
            <Icon size={14} />
            {ruleLevelLabel[level]}
          </button>
        );
      })}
    </span>
  );
}

/** Danh sách vi phạm đang chặn việc chuyển quy tắc sang Áp dụng, mỗi dòng dẫn tới hồ sơ liên quan. */
function ConflictList({ treeId, violations }: { treeId: string; violations: RuleViolationView[] }) {
  return (
    <div className="mt-3 rounded-lg border border-[#d9a49d] bg-[#fff8f6] p-3 text-sm text-[#7d2f26]">
      <p className="mt-0 mb-2 font-semibold">
        Chưa chuyển sang Áp dụng được: gia phả đang có {violations.length} chỗ vi phạm. Hãy sửa
        các hồ sơ dưới đây trước.
      </p>
      <ul className="m-0 grid gap-1 p-0">
        {violations.map((violation, index) => (
          <li key={`${violation.message}-${index}`} className="flex list-none items-start gap-2">
            <span className="min-w-0 flex-1">{violation.message}</span>
            {violation.personIds[0] && (
              <Link
                to={`/trees/${treeId}/persons/${violation.personIds[0]}`}
                className="inline-flex shrink-0 items-center text-xs font-semibold"
              >
                Mở hồ sơ <ChevronRight size={13} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Cài đặt quy tắc gia phả: trưởng họ chọn Áp dụng, Cảnh báo hoặc Tắt cho từng quy tắc và chỉnh
 * các mốc. Thành viên khác chỉ xem. Quy tắc cố định luôn hiện để mọi người biết.
 */
export function TreeRulesPage() {
  const { treeId = "" } = useParams();
  const client = useQueryClient();
  const notice = useNotifications();
  const query = useQuery({
    queryKey: ["tree-rules", treeId],
    queryFn: () => getTreeRules(treeId),
    enabled: Boolean(treeId),
  });
  const saved = useMemo(
    () => (query.data ? toDraft(query.data.settings) : defaultDraft()),
    [query.data],
  );
  const [draft, setDraft] = useState<Draft>(saved);
  const [conflicts, setConflicts] = useState<Partial<Record<RuleCode, RuleViolationView[]>>>({});
  useEffect(() => setDraft(saved), [saved]);
  const canEdit = Boolean(query.data?.canEdit);
  const dirty = !sameDraft(draft, saved);
  const atDefault = sameDraft(draft, defaultDraft());
  const paramErrors = Object.fromEntries(
    PARAM_KEYS.map((key) => [key, paramError(key, draft.params[key])]),
  ) as Record<ParamKey, string | null>;
  const formError =
    Object.values(paramErrors).find(Boolean) ?? ruleSettingsError(fromDraft(draft));

  const save = useMutation({
    mutationFn: () => saveTreeRules(treeId, fromDraft(draft)),
    onSuccess: (data) => {
      client.setQueryData(["tree-rules", treeId], data);
      setConflicts({});
      notice.toast("Đã lưu cài đặt quy tắc", "success");
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "RULE_SETTINGS_CONFLICT") {
        const byRule: Partial<Record<RuleCode, RuleViolationView[]>> = {};
        for (const violation of error.violations) {
          const code = violation.rule as RuleCode;
          (byRule[code] ??= []).push(violation);
        }
        setConflicts(byRule);
        const names = Object.keys(byRule)
          .map((code) => `“${RULES[code as RuleCode]?.label ?? code}”`)
          .join(", ");
        notice.alert(
          "Chưa lưu được",
          `${names}: gia phả đang có dữ liệu vi phạm nên chưa chuyển sang Áp dụng được. Xem danh sách dưới quy tắc, sửa gia phả rồi lưu lại. Bạn cũng có thể để quy tắc ở mức Cảnh báo.`,
        );
        return;
      }
      notice.alert("Không thể lưu", error instanceof Error ? error.message : "Vui lòng thử lại");
    },
  });

  const clearConflict = (code: RuleCode) =>
    setConflicts((current) => {
      const next = { ...current };
      delete next[code];
      return next;
    });
  const setLevel = (code: RuleCode, level: RuleLevel) => {
    setDraft((current) => ({ ...current, levels: { ...current.levels, [code]: level } }));
    // Đổi mức thì danh sách vi phạm cũ không còn đúng.
    clearConflict(code);
  };
  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[
          { label: query.data?.treeName ?? "Gia phả", to: `/trees/${treeId}/overview` },
          { label: "Quy tắc gia phả" },
        ]}
        headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8"
      >
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={compactSecondaryButtonClass}
              disabled={atDefault || save.isPending}
              onClick={async () => {
                if (
                  await notice.confirm(
                    "Đặt lại mặc định?",
                    "Mọi quy tắc về mức và mốc mặc định. Thay đổi chỉ áp dụng khi bạn bấm Lưu.",
                    { confirm: "Đặt lại", cancel: "Quay lại" },
                  )
                ) {
                  setDraft(defaultDraft());
                  setConflicts({});
                }
              }}
            >
              <RotateCcw size={16} /> Đặt lại mặc định
            </button>
            {dirty && (
              <button
                type="button"
                className={compactSecondaryButtonClass}
                disabled={save.isPending}
                onClick={() => {
                  setDraft(saved);
                  setConflicts({});
                }}
              >
                <X size={16} /> Hủy
              </button>
            )}
            <button
              type="button"
              className={compactPrimaryButtonClass}
              disabled={!dirty || Boolean(formError) || save.isPending}
              title={formError ?? undefined}
              onClick={() => save.mutate()}
            >
              <Save size={16} /> {save.isPending ? "Đang lưu…" : "Lưu"}
            </button>
          </div>
        )}
      </PageBreadcrumbBar>
      <PageHeading title="Quy tắc gia phả" className="mb-5" />
      {query.isLoading && <p className="text-ink-muted">Đang tải…</p>}
      {query.isError && (
        <p className="text-[#8d3d32]">
          {query.error instanceof Error ? query.error.message : "Không tải được cài đặt"}
        </p>
      )}
      {query.data && (
        <div className="grid gap-5">
          <section className={`${surfaceCardClass} p-5`}>
            <h2 className={`${cardTitleClass} mb-1`}>
              <SlidersHorizontal size={20} className="text-accent-deep" /> Quy tắc tùy chỉnh
            </h2>
            <ul className="m-0 divide-y divide-neutral-300 p-0">
              {CONFIGURABLE_RULES.map((code) => {
                const rule = RULES[code];
                const param = rule.param;
                const error = param ? paramErrors[param] : null;
                return (
                  <li key={code} className="list-none py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-80">
                        {param ? (
                          <label className="flex flex-wrap items-baseline gap-x-2 text-base leading-6 font-semibold text-ink">
                            {rule.label}:
                            <span
                              className={`inline-flex items-baseline gap-1.5 ${draft.levels[code] === "OFF" ? "opacity-50" : ""}`}
                            >
                              <input
                                type="number"
                                inputMode="numeric"
                                min={RULE_PARAM_META[param].min}
                                max={RULE_PARAM_META[param].max}
                                disabled={!canEdit || save.isPending}
                                value={draft.params[param]}
                                aria-invalid={Boolean(error)}
                                onChange={(event) =>
                                  setDraft((current) => ({
                                    ...current,
                                    params: { ...current.params, [param]: event.target.value },
                                  }))
                                }
                                className={`${underlineInputClass} ${error ? "border-[#c84d3c] focus:border-[#c84d3c]" : "border-border-control focus:border-focus"}`}
                              />
                              <span className="font-normal text-ink-muted">
                                {RULE_PARAM_META[param].unit}
                              </span>
                            </span>
                          </label>
                        ) : (
                          <h3 className="m-0 text-base font-semibold text-ink">{rule.label}</h3>
                        )}
                        {error && <p className="mt-1 mb-0 text-sm text-[#b5412f]">{error}</p>}
                        <p className="mt-1 mb-0 text-sm leading-6 text-ink-muted">
                          {ruleDescription(code, param ? draft.params[param] : undefined)}
                        </p>
                      </div>
                      <LevelPicker
                        label={rule.label}
                        value={draft.levels[code]}
                        disabled={!canEdit || save.isPending}
                        onChange={(level) => setLevel(code, level)}
                      />
                    </div>
                    {conflicts[code] && (
                      <ConflictList treeId={treeId} violations={conflicts[code]!} />
                    )}
                  </li>
                );
              })}
            </ul>
            {formError && !Object.values(paramErrors).some(Boolean) && (
              <p className="mt-3 mb-0 text-sm font-semibold text-[#b5412f]">{formError}</p>
            )}
          </section>
          <section className={`${surfaceCardClass} p-5`}>
            <h2 className={cardTitleClass}>
              <ShieldCheck size={20} className="text-accent-deep" /> Quy tắc cố định
            </h2>
            <ul className="m-0 mt-4 grid gap-2.5 p-0">
              {FIXED_RULES.map((rule) => (
                <li
                  key={rule}
                  className="flex list-none items-start gap-2 text-base leading-6 text-ink-soft"
                >
                  <Lock size={15} className="mt-1 shrink-0 text-ink-subtle" />
                  {rule}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </main>
  );
}
