import type {
  FamilyTreeInput,
  FamilyTreeSummary,
  MarriageStatus,
  PersonNode,
  PrimitiveRelationship,
  RelationshipInput,
} from "@family-tree/shared-types";
import {
  maxBirthOrder,
  nextBirthOrder,
  nextMarriageOrder,
} from "@family-tree/shared-types/person";
import {
  Baby,
  Droplet,
  HandHeart,
  Heart,
  HeartCrack,
  HeartHandshake,
  HeartOff,
  Link2,
  MapPin,
  Mars,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Venus,
  X,
} from "lucide-react";
import { capitalize, marriageStatusLabel } from "@family-tree/shared-types/kinship";
import { Avatar } from "../../components/ui/Avatar";
import { Select, type SelectOption } from "../../components/ui/Select";
import { useKinshipTerms } from "../kinship/useKinship";
import { LocationPicker } from "../location/LocationPicker";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formFieldClass,
  formLabelClass,
} from "../../lib/ui-classes";

const fieldClass = formFieldClass;
const labelClass = formLabelClass;

/** Ô số thứ tự (từ 1), kèm nút dùng số gợi ý tiếp theo. */
export function OrderInput({
  value,
  suggestion,
  onChange,
}: {
  value: string;
  suggestion: number | null;
  onChange: (value: string) => void;
}) {
  return (
    <span className="flex items-center gap-2">
      <input
        type="number"
        min={1}
        inputMode="numeric"
        className={`${fieldClass} min-w-0 flex-1`}
        value={value}
        placeholder={suggestion ? `Gợi ý: ${suggestion}` : "Chưa có"}
        onChange={(event) => onChange(event.target.value)}
      />
      {suggestion !== null && value !== String(suggestion) && (
        <button
          type="button"
          className={compactSecondaryButtonClass}
          onClick={(event) => {
            event.preventDefault();
            onChange(String(suggestion));
          }}
        >
          Dùng {suggestion}
        </button>
      )}
    </span>
  );
}

export function DialogShell({
  title,
  description,
  actions,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  /** Dòng mô tả ngắn dưới tiêu đề. */
  description?: React.ReactNode;
  /** Nút thao tác đặt cùng hàng với tiêu đề, trước nút đóng. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 z-90 grid place-items-center overflow-y-auto bg-[rgba(4,15,13,0.72)] p-4 backdrop-blur-xs"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className={`my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto ${wide ? "w-[min(68rem,100%)]" : "w-[min(42rem,100%)]"} rounded-2xl border border-border-default bg-surface-soft p-5 text-ink md:p-6`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="management-dialog-title"
      >
        <header className="mb-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="management-dialog-title"
              className="m-0 font-display text-2xl break-words"
            >
              {title}
            </h2>
            {description && (
              <p className="m-0 mt-1 text-sm text-ink-subtle">{description}</p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {actions}
            <button
              type="button"
              onClick={onClose}
              className="grid size-9 cursor-pointer place-items-center rounded-full border-0 bg-neutral-250 text-ink-strong"
              aria-label="Đóng"
            >
              <X size={18} />
            </button>
          </div>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}

export function PersonAddChoiceDialog({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (mode: "new" | "existing") => void;
}) {
  return (
    <DialogShell title="Thêm thành viên" onClose={onClose}>
      <p className="mt-0 mb-4 text-sm text-ink-subtle">
        Chọn cách bạn muốn thêm người vào gia phả hiện tại.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          className="flex min-h-36 cursor-pointer flex-col items-start gap-3 rounded-xl border border-border-default bg-white p-5 text-left text-ink transition hover:border-accent hover:bg-[#fff8e9]"
          onClick={() => onSelect("new")}
        >
          <span className="grid size-10 place-items-center rounded-full bg-neutral-200 text-accent-deep">
            <UserPlus size={20} />
          </span>
          <span>
            <strong className="block">Tạo thành viên mới</strong>
            <small className="mt-1 block leading-5 text-ink-subtle">
              Nhập thông tin để tạo một hồ sơ hoàn toàn mới.
            </small>
          </span>
        </button>
        <button
          type="button"
          className="flex min-h-36 cursor-pointer flex-col items-start gap-3 rounded-xl border border-border-default bg-white p-5 text-left text-ink transition hover:border-accent hover:bg-[#fff8e9]"
          onClick={() => onSelect("existing")}
        >
          <span className="grid size-10 place-items-center rounded-full bg-neutral-200 text-accent-deep">
            <Link2 size={20} />
          </span>
          <span>
            <strong className="block">Thêm từ gia phả khác</strong>
            <small className="mt-1 block leading-5 text-ink-subtle">
              Liên kết một hồ sơ đã có mà không tạo bản sao.
            </small>
          </span>
        </button>
      </div>
    </DialogShell>
  );
}

export function TreeFormDialog({
  tree,
  pending,
  onClose,
  onSubmit,
}: {
  tree?: FamilyTreeSummary;
  pending: boolean;
  onClose: () => void;
  onSubmit: (value: FamilyTreeInput) => void;
}) {
  const [form, setForm] = useState<FamilyTreeInput>({
    name: tree?.name ?? "",
    description: tree?.description ?? "",
    originPlace: tree?.originPlace ?? "",
    coverUrl: tree?.coverUrl ?? "",
    location: tree?.location ?? null,
  });
  const [showMap, setShowMap] = useState(Boolean(tree?.location));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({
      name: form.name.trim(),
      description: form.description?.trim() || null,
      originPlace: form.originPlace?.trim() || null,
      coverUrl: form.coverUrl?.trim() || null,
      location: form.location ?? null,
    });
  };
  return (
    <DialogShell
      title={tree ? "Chỉnh sửa gia phả" : "Tạo gia phả mới"}
      onClose={onClose}
    >
      <form onSubmit={submit} className="grid gap-4">
        <label className={labelClass}>
          Tên gia phả <span className="sr-only">(bắt buộc)</span>
          <input
            autoFocus
            required
            maxLength={200}
            className={fieldClass}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="Ví dụ: Gia phả họ Nguyễn"
          />
        </label>
        <label className={labelClass}>
          Quê quán / nguồn gốc
          <input
            maxLength={500}
            className={fieldClass}
            value={form.originPlace ?? ""}
            placeholder="Ví dụ: Làng An Phú, Nam Định"
            onChange={(event) =>
              setForm({ ...form, originPlace: event.target.value })
            }
          />
        </label>
        <div className="grid gap-1.5">
          <span className="text-sm font-bold text-ink-label">
            Vị trí trên bản đồ{" "}
            <span className="font-normal text-ink-subtle">(không bắt buộc)</span>
          </span>
          {showMap ? (
            <LocationPicker
              value={form.location ?? null}
              onChange={(location) =>
                setForm((current) => ({ ...current, location }))
              }
              initialQuery={form.originPlace ?? ""}
              mapClassName="h-52"
              onAddressSuggest={(address) =>
                // Quê gốc luôn theo ghim trên bản đồ; vẫn sửa tay được trước khi lưu.
                setForm((current) => ({ ...current, originPlace: address.slice(0, 500) }))
              }
            />
          ) : (
            <button
              type="button"
              className={`${compactSecondaryButtonClass} justify-self-start`}
              onClick={() => setShowMap(true)}
            >
              <MapPin size={15} /> Ghim vị trí dòng họ
            </button>
          )}
        </div>
        <label className={labelClass}>
          Ảnh bìa (URL)
          <input
            type="url"
            className={fieldClass}
            value={form.coverUrl ?? ""}
            onChange={(event) =>
              setForm({ ...form, coverUrl: event.target.value })
            }
            placeholder="https://..."
          />
        </label>
        <label className={labelClass}>
          Mô tả
          <textarea
            rows={4}
            maxLength={2000}
            className={fieldClass}
            value={form.description ?? ""}
            onChange={(event) =>
              setForm({ ...form, description: event.target.value })
            }
          />
        </label>
        <footer className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            className={compactSecondaryButtonClass}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            className={compactPrimaryButtonClass}
            disabled={pending || !form.name.trim()}
          >
            {pending ? "Đang lưu…" : tree ? "Lưu thay đổi" : "Tạo gia phả"}
          </button>
        </footer>
      </form>
    </DialogShell>
  );
}

const marriageStatusIcons: Record<MarriageStatus, typeof Heart> = {
  UNMARRIED: HeartHandshake,
  MARRIED: Heart,
  SEPARATED: HeartOff,
  DIVORCED: HeartCrack,
};

export const marriageStatusOptions = (
  ["UNMARRIED", "MARRIED", "SEPARATED", "DIVORCED"] as const
).map((value) => ({
  value,
  label: marriageStatusLabel[value],
  icon: marriageStatusIcons[value],
}));

/**
 * Thứ tự con và lần kết hôn gợi ý cho quan hệ đang nhập. Con: số tiếp theo trong dãy của tập cha
 * mẹ mới (cha mẹ đang có của người con, thêm người cha/mẹ đang chọn). Vợ chồng: số tiếp theo của
 * người có nhiều cặp hơn.
 */
function suggestedOrder(
  edges: readonly PrimitiveRelationship[],
  type: PrimitiveRelationship["type"],
  fromPersonId: string,
  toPersonId: string,
  editingId?: string,
) {
  if (!fromPersonId || !toPersonId) return null;
  const others = edges.filter((edge) => edge.id !== editingId);
  if (type === "SPOUSE")
    return Math.max(
      nextMarriageOrder(others, fromPersonId),
      nextMarriageOrder(others, toPersonId),
    );
  const parents = new Set(
    others
      .filter((edge) => edge.type === "PARENT_CHILD" && edge.toPersonId === toPersonId)
      .map((edge) => edge.fromPersonId),
  );
  parents.add(fromPersonId);
  return nextBirthOrder(others, parents, toPersonId);
}

/** Số lớn nhất được chọn cho "con thứ mấy" của người con trong dãy của tập cha mẹ mới. */
function birthOrderLimit(
  edges: readonly PrimitiveRelationship[],
  fromPersonId: string,
  toPersonId: string,
  editingId?: string,
) {
  if (!fromPersonId || !toPersonId) return 1;
  const others = edges.filter((edge) => edge.id !== editingId);
  const parents = new Set(
    others
      .filter((edge) => edge.type === "PARENT_CHILD" && edge.toPersonId === toPersonId)
      .map((edge) => edge.fromPersonId),
  );
  parents.add(fromPersonId);
  return maxBirthOrder(others, parents, toPersonId);
}

export function RelationshipFormDialog({
  persons,
  edges = [],
  relationship,
  pending,
  onClose,
  onSubmit,
}: {
  persons: PersonNode[];
  /** Quan hệ đang có trong cây, để gợi ý thứ tự con và lần kết hôn. */
  edges?: readonly PrimitiveRelationship[];
  relationship?: PrimitiveRelationship;
  pending: boolean;
  onClose: () => void;
  onSubmit: (value: RelationshipInput) => void;
}) {
  const terms = useKinshipTerms();
  const [form, setForm] = useState({
    type: relationship?.type ?? ("PARENT_CHILD" as const),
    fromPersonId: relationship?.fromPersonId ?? "",
    toPersonId: relationship?.toPersonId ?? "",
    parentKind: relationship?.parentKind ?? ("BIOLOGICAL" as const),
    birthOrder: relationship?.birthOrder?.toString() ?? "",
    marriageStatus: relationship?.marriageStatus ?? ("MARRIED" as const),
    marriageOrder: relationship?.marriageOrder?.toString() ?? "",
  });
  const suggestion = suggestedOrder(
    edges,
    form.type,
    form.fromPersonId,
    form.toPersonId,
    relationship?.id,
  );
  // Con thứ mấy: chỉ chọn được 1..(số con đã có số trong dãy + 1). Quan hệ cũ chưa có số thì giữ
  // được "Chưa rõ" để sửa thuộc tính khác không tự gán số.
  const maxOrder = birthOrderLimit(
    edges,
    form.fromPersonId,
    form.toPersonId,
    relationship?.id,
  );
  const allowUnknown = Boolean(relationship) && relationship?.birthOrder == null;
  const birthOrderValue =
    form.birthOrder && Number(form.birthOrder) <= maxOrder
      ? form.birthOrder
      : allowUnknown && !form.birthOrder
        ? ""
        : String(maxOrder);
  const birthOrderOptions: SelectOption<string>[] = [
    ...(allowUnknown ? [{ value: "", label: "Chưa rõ" }] : []),
    ...Array.from({ length: maxOrder }, (_, index) => ({
      value: String(index + 1),
      label: `Con thứ ${index + 1}`,
      ...(index + 1 === maxOrder ? { description: "Sau cùng" } : {}),
    })),
  ];
  const [activeMemberSlot, setActiveMemberSlot] = useState<
    "fromPersonId" | "toPersonId"
  >("fromPersonId");
  const [memberSearch, setMemberSearch] = useState("");
  const relationshipFieldsRef = useRef<HTMLDivElement>(null);
  const [relationshipFieldsHeight, setRelationshipFieldsHeight] = useState(0);
  const selectedFirst = persons.find(
    (person) => person.id === form.fromPersonId,
  );
  const selectedSecond = persons.find(
    (person) => person.id === form.toPersonId,
  );
  const choosePerson = (personId: string) => {
    setForm((current) => ({ ...current, [activeMemberSlot]: personId }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const number = (value: string) => (value ? Number(value) : null);
    onSubmit({
      type: form.type,
      fromPersonId: form.fromPersonId,
      toPersonId: form.toPersonId,
      ...(form.type === "PARENT_CHILD"
        ? {
            parentKind: form.parentKind,
            birthOrder: number(birthOrderValue),
          }
        : {
            marriageStatus: form.marriageStatus,
            marriageOrder: number(form.marriageOrder),
          }),
    });
  };
  const firstLabel =
    form.type === "PARENT_CHILD" ? capitalize(terms.parentWord) : "Người thứ nhất";
  const secondLabel = form.type === "PARENT_CHILD" ? "Con" : "Người thứ hai";
  const normalizedSearch = memberSearch
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLocaleLowerCase("vi")
    .trim();
  const visiblePersons = persons.filter((person) =>
    `${person.fullName} ${person.preferredName ?? ""} #${person.code}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .toLocaleLowerCase("vi")
      .includes(normalizedSearch),
  );
  useEffect(() => {
    const fields = relationshipFieldsRef.current;
    if (relationship || !fields) return;
    const measure = () =>
      setRelationshipFieldsHeight(fields.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(fields);
    return () => observer.disconnect();
  }, [relationship]);
  return (
    <DialogShell
      title={relationship ? "Chỉnh sửa quan hệ" : "Thêm quan hệ"}
      onClose={onClose}
      wide={!relationship}
    >
      <form
        onSubmit={submit}
        className={`grid gap-4 ${relationship ? "" : "md:grid-cols-[minmax(17rem,0.85fr)_minmax(20rem,1.15fr)]"}`}
      >
        {!relationship && (
          <aside
            className="grid min-h-0 grid-rows-[auto_auto_minmax(0,1fr)] gap-3 rounded-lg border border-border-control bg-white p-3 md:h-[var(--member-panel-height)]"
            style={
              relationshipFieldsHeight
                ? ({
                    "--member-panel-height": `${relationshipFieldsHeight}px`,
                  } as CSSProperties)
                : undefined
            }
          >
            <h3 className="m-0 text-sm font-bold">Chọn thành viên</h3>
            <div className="relative">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
              />
              <input
                type="text"
                className={`${fieldClass} h-11 pl-9 pr-9`}
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
                placeholder="Tìm tên thành viên"
                aria-label="Tìm thành viên"
              />
              {memberSearch && (
                <button
                  type="button"
                  className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-subtle hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
                  onClick={() => setMemberSearch("")}
                  aria-label="Xóa nội dung tìm kiếm"
                  title="Xóa nội dung tìm kiếm"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="grid min-h-0 max-h-[42vh] content-start gap-1 overflow-y-auto md:max-h-none">
              {visiblePersons.map((person) => {
                const assignedRole =
                  person.id === form.fromPersonId
                    ? firstLabel
                    : person.id === form.toPersonId
                      ? secondLabel
                      : null;
                const alreadyInOtherSlot =
                  activeMemberSlot === "fromPersonId"
                    ? person.id === form.toPersonId
                    : person.id === form.fromPersonId;
                return (
                  <button
                    key={person.id}
                    type="button"
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-transparent bg-white px-2 py-1.5 text-left text-sm focus:border-focus focus:bg-white focus:outline-none focus-visible:bg-white disabled:cursor-not-allowed disabled:opacity-50 ${assignedRole ? "border-accent" : ""}`}
                    onClick={() => choosePerson(person.id)}
                    disabled={alreadyInOtherSlot}
                  >
                    <Avatar
                      name={person.fullName}
                      src={person.avatarUrl}
                      gender={person.gender}
                      deceased={person.isDeceased}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      <small className="mr-1 font-normal text-ink-subtle">#{person.code}</small>
                      {person.fullName}
                    </span>
                    {assignedRole && (
                      <span className="shrink-0 text-xs text-accent-deep">
                        {assignedRole}
                      </span>
                    )}
                  </button>
                );
              })}
              {!visiblePersons.length && (
                <p className="m-0 px-2 py-4 text-center text-sm text-ink-subtle">
                  Không tìm thấy thành viên phù hợp.
                </p>
              )}
            </div>
          </aside>
        )}
        <div
          ref={relationshipFieldsRef}
          className="grid grid-cols-1 content-start gap-4 md:self-start"
        >
          <label className={labelClass}>
            Loại quan hệ
            {relationship ? (
              <span className={`${fieldClass} bg-surface-hover`}>
                {terms.typeLabel(form.type)}
              </span>
            ) : (
              <Select<typeof form.type>
                label="Loại quan hệ"
                value={form.type}
                onChange={(type) => setForm({ ...form, type })}
                options={[
                  { value: "PARENT_CHILD", label: terms.typeLabel("PARENT_CHILD"), icon: Baby },
                  { value: "SPOUSE", label: terms.typeLabel("SPOUSE"), icon: Heart },
                ]}
              />
            )}
          </label>
          {relationship ? (
            <>
              <div className={labelClass}>
                {firstLabel}
                <span className={`${fieldClass} bg-surface-hover`}>
                  {selectedFirst?.fullName ?? "Thành viên"}
                </span>
              </div>
              <div className={labelClass}>
                {secondLabel}
                <span className={`${fieldClass} bg-surface-hover`}>
                  {selectedSecond?.fullName ?? "Thành viên"}
                </span>
              </div>
            </>
          ) : (
            <div className="grid gap-4">
              {[
                {
                  person: selectedFirst,
                  label: firstLabel,
                  slot: "fromPersonId" as const,
                },
                {
                  person: selectedSecond,
                  label: secondLabel,
                  slot: "toPersonId" as const,
                },
              ].map(({ person, label, slot }) => (
                <div className={labelClass} key={slot}>
                  <span>{label}</span>
                  <div className="relative">
                    <button
                      type="button"
                      className={`${fieldClass} h-11 cursor-pointer text-left ${person ? "pr-10" : ""} ${activeMemberSlot === slot ? "border-focus" : ""}`}
                      onClick={() => setActiveMemberSlot(slot)}
                      aria-pressed={activeMemberSlot === slot}
                    >
                      {person?.fullName ?? (
                        <span className="text-ink-subtle">Chưa chọn</span>
                      )}
                    </button>
                    {person && (
                      <button
                        type="button"
                        className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-subtle hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
                        onClick={() => {
                          setForm((current) => ({ ...current, [slot]: "" }));
                          setActiveMemberSlot(slot);
                        }}
                        aria-label={`Bỏ ${label.toLocaleLowerCase("vi")}`}
                        title={`Bỏ ${label.toLocaleLowerCase("vi")}`}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {form.type === "PARENT_CHILD" ? (
            <>
              <label className={labelClass}>
                Loại {terms.parentWord}
                <Select<typeof form.parentKind>
                  label={`Loại ${terms.parentWord}`}
                  value={form.parentKind}
                  onChange={(parentKind) => setForm({ ...form, parentKind })}
                  options={[
                    { value: "BIOLOGICAL", label: "Ruột", icon: Droplet },
                    { value: "ADOPTIVE", label: "Nuôi", icon: HandHeart },
                  ]}
                />
              </label>
              <label className={labelClass}>
                Con thứ mấy (trong cặp {terms.parentWord})
                <Select<string>
                  label="Con thứ mấy"
                  value={birthOrderValue}
                  onChange={(birthOrder) => setForm({ ...form, birthOrder })}
                  options={birthOrderOptions}
                  disabled={!form.fromPersonId || !form.toPersonId}
                />
                <span className="text-xs font-normal text-ink-muted">
                  Con lớn nhất là 1, liền nhau. Chọn số đã có người thì người đó và các em lùi một số.
                  Con với mỗi {terms.spouseWord} đánh số riêng từ 1.
                </span>
              </label>
            </>
          ) : (
            <>
              <label className={labelClass}>
                Trạng thái
                <Select<typeof form.marriageStatus>
                  label="Trạng thái"
                  value={form.marriageStatus}
                  onChange={(marriageStatus) => setForm({ ...form, marriageStatus })}
                  options={marriageStatusOptions}
                />
              </label>
              <label className={labelClass}>
                Lần kết hôn (cặp thứ mấy)
                <OrderInput
                  value={form.marriageOrder}
                  suggestion={suggestion}
                  onChange={(marriageOrder) => setForm({ ...form, marriageOrder })}
                />
              </label>
            </>
          )}
        </div>
        <footer className={`mt-2 flex justify-end gap-2 ${relationship ? "" : "md:col-span-2"}`}>
          <button
            type="button"
            className={compactSecondaryButtonClass}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            className={compactPrimaryButtonClass}
            disabled={
              pending ||
              !form.fromPersonId ||
              !form.toPersonId ||
              persons.length < 2 ||
              form.fromPersonId === form.toPersonId
            }
          >
            {pending
              ? "Đang lưu…"
              : relationship
                ? "Lưu thay đổi"
                : "Thêm quan hệ"}
          </button>
        </footer>
      </form>
    </DialogShell>
  );
}

export function RelationshipManagerDialog({
  persons,
  relationships,
  deletingId,
  onAdd,
  onEdit,
  onDelete,
  onClose,
}: {
  persons: PersonNode[];
  relationships: PrimitiveRelationship[];
  deletingId?: string;
  onAdd: () => void;
  onEdit: (relationship: PrimitiveRelationship) => void;
  onDelete: (relationship: PrimitiveRelationship) => void;
  onClose: () => void;
}) {
  const terms = useKinshipTerms();
  const names = new Map(persons.map((person) => [person.id, person.fullName]));
  return (
    <DialogShell title="Quản lý quan hệ" onClose={onClose}>
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          className={compactPrimaryButtonClass}
          onClick={onAdd}
          disabled={persons.length < 2}
        >
          <Plus size={16} /> Thêm quan hệ
        </button>
      </div>
      <div className="max-h-[60vh] divide-y divide-neutral-350 overflow-y-auto rounded-xl border border-border-control bg-white">
        {relationships.map((relationship) => (
          <div key={relationship.id} className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <strong className="block text-sm text-ink-strong">
                {terms.typeLabel(relationship.type)}
              </strong>
              <span className="block truncate text-sm text-ink-muted">
                {names.get(relationship.fromPersonId)} →{" "}
                {names.get(relationship.toPersonId)}
              </span>
            </div>
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => onEdit(relationship)}
            >
              <Pencil size={15} /> Sửa
            </button>
            <button
              type="button"
              className="grid size-9 cursor-pointer place-items-center rounded-lg border border-[#d9a49d] bg-[#fff8f6] text-[#a33d32] disabled:opacity-50"
              disabled={deletingId === relationship.id}
              onClick={() => onDelete(relationship)}
              aria-label="Xóa quan hệ"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {!relationships.length && (
          <p className="m-0 p-8 text-center text-sm text-ink-subtle">
            Gia phả chưa có quan hệ nào.
          </p>
        )}
      </div>
    </DialogShell>
  );
}
