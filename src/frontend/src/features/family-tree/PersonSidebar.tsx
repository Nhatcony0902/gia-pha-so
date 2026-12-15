import type {
  MarriageStatus,
  PersonNode,
  PersonSidebarDetail,
  RelatedPerson,
  PrimitiveRelationship,
} from "@family-tree/shared-types";
import { capitalize, marriageStatusLabel } from "@family-tree/shared-types/kinship";
import {
  deathDateSolar,
  formatDeathDate,
  formatLunar,
  formatPartialDate,
  lunarAnniversaryOf,
  todayPartialDate,
  yearsBetween,
} from "@family-tree/shared-types/person";
import {
  BookOpenText,
  ChevronRight,
  IdCard,
  MousePointerClick,
  Pencil,
  Trash2,
  Users,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../../components/ui/Avatar";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";
import { AskAiButton } from "../chatbot/AskAiButton";
import { usePublicView } from "./usePublicView";
import { DraftChangeNote } from "../drafts/DraftBadge";
import { useTreeView, viewHref } from "../drafts/view";
import { useKinshipTerms } from "../kinship/useKinship";

/** "12/2 âm lịch", tính từ ngày mất. Giỗ làm vào tháng thường kể cả khi mất vào tháng nhuận. */
function deathAnniversaryText(person: PersonSidebarDetail) {
  const lunar = lunarAnniversaryOf(person);
  return lunar ? formatLunar(lunar.day, lunar.month, false) : null;
}

/**
 * Khung bảng thông tin bên phải: trên màn hình rộng là cột cố định bên phải sơ đồ/danh sách;
 * trên điện thoại là ngăn kéo từ dưới lên che một phần màn hình.
 */
const panelBaseClass =
  "right-0 bottom-0 left-0 top-[38%] flex flex-col overflow-hidden rounded-t-2xl border-t border-border-default bg-surface shadow-[0_-12px_32px_rgba(24,51,46,0.12)] animate-[drawer-in_0.22s_ease-out] min-[801px]:left-auto min-[801px]:w-92 min-[801px]:rounded-none min-[801px]:border-t-0 min-[801px]:border-l min-[801px]:shadow-none min-[801px]:animate-[sidebar-in_0.22s_ease-out]";
const sidebarClass = `absolute z-10 min-[801px]:top-0 ${panelBaseClass}`;
const fixedSidebarClass = `fixed z-40 min-[801px]:top-[var(--app-header-h)] ${panelBaseClass}`;
const footerClass = "grid shrink-0 gap-2 border-t border-border-default bg-surface-soft p-4";

/**
 * Nút đóng ở góc trên bên phải. Chỉ dùng khi không có nút ẩn/hiện bảng ở chỗ khác (danh sách
 * thành viên, quan hệ, bảng xem hồ sơ khi thêm thành viên); trên sơ đồ thì không hiện.
 */
function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      className="absolute top-3 right-3 z-1 grid size-8 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-soft transition-colors hover:bg-surface-hover hover:text-ink"
      type="button"
      onClick={onClose}
      aria-label="Đóng"
      title="Đóng"
    >
      <X size={17} aria-hidden="true" />
    </button>
  );
}

/** Tiêu đề một nhóm trong bảng: biểu tượng không nền, màu chữ, và tên nhóm. */
function SectionTitle({ Icon, children }: { Icon: LucideIcon; children: ReactNode }) {
  return (
    <h3 className="m-0 mb-2.5 flex items-center gap-2 font-display text-sm font-semibold text-ink">
      <Icon size={16} className="shrink-0 text-ink" aria-hidden="true" />
      {children}
    </h3>
  );
}

const emptyText = (text: string) => <p className="m-0 text-sm text-ink-subtle">{text}</p>;

/**
 * Bảng thông tin đang mở nhưng chưa chọn ai. Chỉ hiện trên màn hình rộng: trên điện thoại bảng
 * là ngăn kéo che sơ đồ, nên chỉ mở khi đã chọn một người.
 */
export function EmptySidebar() {
  return (
    <aside className={`${sidebarClass} max-[800px]:hidden`} aria-label="Thông tin thành viên">
      <div className="grid flex-1 place-items-center px-6 text-center">
        <div className="grid justify-items-center gap-2">
          <MousePointerClick size={26} className="text-ink" aria-hidden="true" />
          <p className="m-0 font-display text-base font-semibold text-ink">Chưa chọn ai</p>
          <p className="m-0 text-sm leading-6 text-ink-subtle">
            Bấm vào một người hoặc một đường quan hệ trên sơ đồ để xem thông tin.
          </p>
        </div>
      </div>
    </aside>
  );
}

/** Xưng hô của người xem với người đang mở. linked = tài khoản đã gắn với một hồ sơ trong gia phả. */
export type SidebarKinship = { linked: boolean; isMe: boolean; call: string | null };

/** Tuổi (còn sống) hoặc hưởng thọ (đã mất). Thiếu tháng hoặc ngày thì tính theo năm. */
function age(person: PersonSidebarDetail) {
  if (!person.birthDate) return null;
  if (person.isDeceased)
    return person.deathDate
      ? yearsBetween(person.birthDate, deathDateSolar(person.deathDate)!)
      : null;
  return yearsBetween(person.birthDate, todayPartialDate());
}

const statusLabel = (status: MarriageStatus | "CO_PARENT" | null) =>
  status === "CO_PARENT"
    ? "Có con chung"
    : status
      ? marriageStatusLabel[status]
      : "Không rõ";

const genderLabel = (gender: RelatedPerson["gender"]) =>
  gender === "MALE"
    ? "Nam"
    : gender === "FEMALE"
      ? "Nữ"
      : "Khác";

/** Một người thân: ảnh đại diện, tên, vai trò (cha, mẹ, vợ…) hoặc ghi chú, năm sinh. */
function PersonButton({
  person,
  onSelect,
  context,
  role,
}: {
  person: RelatedPerson | PersonNode;
  onSelect: (personId: string) => void;
  context?: string | undefined;
  role?: string | undefined;
}) {
  const year = person.birthDate?.year ?? null;
  const name = person.preferredName ?? person.fullName;
  const detail = [role, context].filter(Boolean).join(" · ");
  const accessibleDetails = [
    role,
    name,
    genderLabel(person.gender),
    year,
    person.isDeceased ? "Đã mất" : null,
    context,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <button
      type="button"
      className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-neutral-100 p-2 text-left text-ink-strong transition-colors hover:bg-neutral-250 focus-visible:outline-2 focus-visible:outline-focus"
      onClick={() => onSelect(person.id)}
      aria-label={accessibleDetails}
    >
      <Avatar
        name={person.fullName}
        src={person.avatarUrl}
        gender={person.gender}
        deceased={person.isDeceased}
        size="sm"
      />
      <span className="grid min-w-0 flex-1">
        <strong className="truncate text-[0.8rem] font-bold">{name}</strong>
        {(detail || person.isDeceased) && (
          <small className="truncate text-[0.7rem] text-ink-subtle">
            {detail}
            {person.isDeceased ? `${detail ? " · " : ""}Đã mất` : ""}
          </small>
        )}
      </span>
      {year && (
        <small className="shrink-0 text-[0.7rem] font-semibold text-ink-muted tabular-nums">
          {year}
        </small>
      )}
      <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-neutral-700" />
    </button>
  );
}

/** "Bạn gọi là: Chú". Tài khoản chưa gắn hồ sơ trong gia phả thì không hiện gì. */
export function KinshipBadge({
  kinship,
  className = "mt-2",
}: {
  kinship: SidebarKinship;
  className?: string;
}) {
  const terms = useKinshipTerms();
  if (kinship.isMe)
    return (
      <div className={className}>
        <span className="inline-flex rounded-full bg-neutral-250 px-2.5 py-1 text-xs font-semibold text-brand-800">
          Đây là {terms.term("SELF")}
        </span>
      </div>
    );
  if (!kinship.linked || !kinship.call) return null;
  return (
    <div className={className}>
      <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4e0] px-2.5 py-1 text-xs text-[#7a571e]">
        Bạn gọi là <strong className="font-bold">{capitalize(kinship.call)}</strong>
      </span>
    </div>
  );
}

/** Xưng hô của người xem với người đang mở, dạng chữ (không dùng nhãn). */
function KinshipText({ kinship }: { kinship: SidebarKinship }) {
  const terms = useKinshipTerms();
  if (kinship.isMe)
    return <p className="m-0 text-sm font-semibold text-accent-deep">Đây là {terms.term("SELF")}</p>;
  if (!kinship.linked || !kinship.call) return null;
  return (
    <p className="m-0 text-sm text-ink-soft">
      Bạn gọi là <strong className="font-bold text-accent-deep">{capitalize(kinship.call)}</strong>
    </p>
  );
}

/** Nhóm nhỏ trong danh sách người thân (Cha mẹ, Vợ chồng, Con cái). */
function RelativeGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <h4 className="m-0 text-[0.7rem] font-bold tracking-wide text-ink-subtle uppercase">{title}</h4>
      {children}
    </div>
  );
}

function FamilyConnections({
  person,
  onSelectPerson,
}: {
  person: PersonSidebarDetail;
  onSelectPerson: (personId: string) => void;
}) {
  const terms = useKinshipTerms();
  const parents = [...person.parents].sort((left, right) => {
    const order = { MALE: 0, FEMALE: 1, OTHER: 2 };
    return order[left.person.gender] - order[right.person.gender];
  });
  const partnerFamilies = person.partnerFamilies.filter(
    (family) => family.partner,
  );
  const children = person.partnerFamilies.flatMap((family, familyIndex) =>
    family.children.map((child) => ({
      child,
      partner: family.partner,
      key: `${family.partner?.id ?? `unknown-${familyIndex}`}-${child.id}`,
    })),
  );

  return (
    <section>
      <SectionTitle Icon={Users}>Người thân</SectionTitle>
      {parents.length || partnerFamilies.length || children.length ? (
        <div className="grid gap-3">
          {parents.length > 0 && (
            <RelativeGroup title={capitalize(terms.parentWord)}>
              {parents.map(({ person: parent, parentKind }) => (
                <PersonButton
                  key={parent.id}
                  person={parent}
                  onSelect={onSelectPerson}
                  role={`${terms.Role("PARENT", parent.gender)}${parentKind === "ADOPTIVE" ? " nuôi" : ""}`}
                />
              ))}
            </RelativeGroup>
          )}
          {partnerFamilies.length > 0 && (
            <RelativeGroup title={capitalize(terms.spouseWord)}>
              {partnerFamilies.map((family) => (
                <PersonButton
                  key={family.partner!.id}
                  person={family.partner!}
                  onSelect={onSelectPerson}
                  role={statusLabel(family.relationshipStatus)}
                />
              ))}
            </RelativeGroup>
          )}
          {children.length > 0 && (
            <RelativeGroup title="Con cái">
              {children.map(({ child, partner, key }) => (
                <PersonButton
                  key={key}
                  person={child}
                  onSelect={onSelectPerson}
                  context={
                    partner
                      ? `Con với ${partner.preferredName ?? partner.fullName}`
                      : undefined
                  }
                />
              ))}
            </RelativeGroup>
          )}
        </div>
      ) : (
        emptyText("Chưa có thông tin người thân.")
      )}
    </section>
  );
}

const footerCols: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };

export function PersonSidebar({
  treeId,
  person,
  loading,
  onClose,
  onSelectPerson,
  onDelete,
  deleting,
  placement = "absolute",
  kinship,
  closable = true,
}: {
  treeId: string;
  person?: PersonSidebarDetail;
  loading: boolean;
  onClose: () => void;
  /** Hiện nút đóng. Trên sơ đồ đã có nút ẩn/hiện bảng ở thanh công cụ nên tắt. */
  closable?: boolean;
  onSelectPerson: (personId: string) => void;
  /** Không truyền thì ẩn nút xóa (người xem không có quyền xóa người này). */
  onDelete?: () => void;
  deleting?: boolean;
  placement?: "absolute" | "fixed";
  kinship?: SidebarKinship;
}) {
  const treeView = useTreeView();
  // Người ngoài xem gia phả công khai: không có nút Hỏi AI.
  const publicView = usePublicView(treeId) !== false;
  const rows = person
    ? [
        ["Giới tính", genderLabel(person.gender)],
        ["Trạng thái", person.isDeceased ? "Đã mất" : "Còn sống"],
        [person.isDeceased ? "Hưởng thọ" : "Tuổi", age(person)?.toString()],
        ["Ngày sinh", formatPartialDate(person.birthDate)],
        ["Nơi sinh", person.birthPlace],
        ["Ngày mất", formatDeathDate(person.deathDate)],
        ["Ngày giỗ", deathAnniversaryText(person)],
        ["Nơi mất", person.deathPlace],
        ["Quê quán", person.hometown],
        ["Chức danh", person.title],
        ["Nghề nghiệp", person.occupation],
        // Hồ sơ đã liên kết tài khoản: email của hồ sơ luôn là email đăng ký tài khoản đó.
        ["Email", person.isMapped ? person.email : null],
      ].filter(([, value]) => Boolean(value))
    : [];

  return (
    <aside
      className={placement === "fixed" ? fixedSidebarClass : sidebarClass}
      aria-label="Thông tin thành viên"
    >
      {closable && <CloseButton onClose={onClose} />}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && (
          <div className="grid min-h-60 place-items-center text-sm text-ink-muted">
            Đang tải thông tin…
          </div>
        )}
        {!loading && person && (
          <div className="grid gap-6 p-5">
            <div className="grid justify-items-center gap-1.5 text-center">
              <Avatar
                name={person.fullName}
                src={person.avatarUrl}
                gender={person.gender}
                deceased={person.isDeceased}
                size="2xl"
                className="mb-1.5 font-display text-[2.6rem]!"
              />
              <DraftChangeNote person={person} />
              <h2 className="m-0 font-display text-xl leading-snug font-semibold">
                {person.fullName}
              </h2>
              {/* Mã số, tên thường gọi và xưng hô gộp thành một dòng chữ, không dùng nhãn. */}
              <p className="m-0 text-sm text-ink-muted">
                {[
                  `Mã số #${person.code}`,
                  person.preferredName && `Thường gọi: ${person.preferredName}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {kinship && <KinshipText kinship={kinship} />}
            </div>

            <section>
              <SectionTitle Icon={IdCard}>Thông tin</SectionTitle>
              {rows.length ? (
                <dl className="m-0 divide-y divide-neutral-250 rounded-xl border border-border-default px-3">
                  {rows.map(([label, value]) => (
                    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 py-2" key={label}>
                      <dt className="text-[0.78rem] text-ink-subtle">{label}</dt>
                      <dd className="m-0 text-[0.84rem] font-semibold break-words text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                emptyText("Chưa có thông tin hồ sơ.")
              )}
            </section>

            <FamilyConnections person={person} onSelectPerson={onSelectPerson} />

            {person.biography && (
              <section>
                <SectionTitle Icon={BookOpenText}>
                  Tiểu sử
                  {person.biographyAiGenerated && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-[#e2c58f] bg-[#fdf6e8] px-2 py-0.5 font-sans text-xs font-semibold text-[#7a5016]"
                      title="Tiểu sử có phần do AI viết, chưa được xác nhận đã kiểm tra (LMS-015)"
                    >
                      <Sparkles size={12} aria-hidden="true" /> AI tạo
                    </span>
                  )}
                </SectionTitle>
                <p className="m-0 rounded-xl bg-surface-soft p-3 text-sm leading-6 whitespace-pre-line text-ink-soft">
                  {person.biography}
                </p>
              </section>
            )}
          </div>
        )}
      </div>
      {!loading && person && (
        <footer
          className={`${footerClass} ${footerCols[1 + (publicView ? 0 : 1) + (onDelete ? 1 : 0)]}`}
        >
          <Link
            className={`${compactPrimaryButtonClass} px-2 text-center no-underline`}
            to={viewHref(`/trees/${treeId}/persons/${person.id}`, treeView)}
          >
            Xem chi tiết
          </Link>
          <AskAiButton
            treeId={treeId}
            about={{ kind: "person", id: person.id }}
            subject={person.fullName}
            className={`${compactSecondaryButtonClass} px-2`}
          />
          {onDelete && (
            <button
              type="button"
              className={`${compactDangerButtonClass} px-2`}
              onClick={onDelete}
              disabled={deleting}
            >
              <Trash2 size={15} />
              {deleting ? "Đang xóa…" : "Xóa"}
            </button>
          )}
        </footer>
      )}
    </aside>
  );
}

type RelationshipSidebarProps = {
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onEdit: (relationship: PrimitiveRelationship) => void;
  onDelete: (relationship: PrimitiveRelationship) => void;
  deletingId?: string | undefined;
  readOnly?: boolean;
  /** Hiện nút đóng. Trên sơ đồ đã có nút ẩn/hiện bảng ở thanh công cụ nên tắt. */
  closable?: boolean;
} & (
  | {
      type: "SPOUSE";
      first: PersonNode;
      second: PersonNode;
      status: MarriageStatus | "CO_PARENT";
      children: PersonNode[];
      relationship?: PrimitiveRelationship | undefined;
    }
  | {
      type: "PARENT_CHILD";
      parents: Array<{
        person: PersonNode;
        relationship: PrimitiveRelationship;
      }>;
      child: PersonNode;
      birthOrder: number | null;
      relationship?: PrimitiveRelationship | undefined;
    }
);

export function RelationshipSidebar(props: RelationshipSidebarProps) {
  const {
    onClose,
    onSelectPerson,
    onEdit,
    onDelete,
    deletingId,
    readOnly,
    closable = true,
  } = props;
  const terms = useKinshipTerms();
  const relationshipActions = (item: PrimitiveRelationship) => (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        className={compactSecondaryButtonClass}
        onClick={() => onEdit(item)}
        aria-label="Sửa quan hệ"
      >
        <Pencil size={14} /> Sửa quan hệ
      </button>
      <button
        type="button"
        className={compactDangerButtonClass}
        onClick={() => onDelete(item)}
        disabled={deletingId === item.id}
        aria-label="Xóa quan hệ"
      >
        <Trash2 size={14} />
        {deletingId === item.id ? "Đang xóa…" : "Xóa"}
      </button>
    </div>
  );
  const title =
    props.type === "PARENT_CHILD" ? terms.typeLabel("PARENT_CHILD") : statusLabel(props.status);

  return (
    <aside className={sidebarClass} aria-label="Thông tin mối quan hệ">
      {closable && <CloseButton onClose={onClose} />}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-6 p-5">
          <div className="grid justify-items-center gap-2 text-center">
            <Users size={28} className="text-ink" aria-hidden="true" />
            <h2 className="m-0 font-display text-xl leading-snug font-semibold">{title}</h2>
          </div>
          {props.type === "PARENT_CHILD" ? (
            <>
              <section>
                <SectionTitle Icon={Users}>{capitalize(terms.parentWord)}</SectionTitle>
                <div className="grid gap-1.5">
                  {props.parents.map(({ person, relationship: parentRelationship }) => (
                    <PersonButton
                      key={person.id}
                      person={person}
                      onSelect={onSelectPerson}
                      role={`${terms.Role("PARENT", person.gender)}${parentRelationship.parentKind === "ADOPTIVE" ? " nuôi" : ""}`}
                    />
                  ))}
                </div>
              </section>
              <section>
                <SectionTitle Icon={Users}>Con</SectionTitle>
                <PersonButton
                  person={props.child}
                  onSelect={onSelectPerson}
                  context={props.birthOrder ? `Con thứ ${props.birthOrder}` : undefined}
                />
              </section>
            </>
          ) : (
            <>
              <section>
                <SectionTitle Icon={Users}>{capitalize(terms.spouseWord)}</SectionTitle>
                <div className="grid gap-1.5">
                  <PersonButton person={props.first} onSelect={onSelectPerson} />
                  <PersonButton person={props.second} onSelect={onSelectPerson} />
                </div>
              </section>
              {props.children.length > 0 && (
                <section>
                  <SectionTitle Icon={Users}>Con cái</SectionTitle>
                  <div className="grid gap-1.5">
                    {props.children.map((child) => (
                      <PersonButton key={child.id} person={child} onSelect={onSelectPerson} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
      {!readOnly && (
        <footer className={footerClass}>
          {props.type === "PARENT_CHILD" && props.parents.length > 1 ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                {props.parents.map(({ person, relationship: parentRelationship }) => (
                  <button
                    key={parentRelationship.id}
                    type="button"
                    className={`${compactSecondaryButtonClass} px-2 text-xs`}
                    onClick={() => onEdit(parentRelationship)}
                  >
                    <Pencil size={14} /> Sửa {terms.role("PARENT", person.gender)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {props.parents.map(({ person, relationship: parentRelationship }) => (
                  <button
                    key={parentRelationship.id}
                    type="button"
                    className={`${compactDangerButtonClass} px-2 text-xs`}
                    onClick={() => onDelete(parentRelationship)}
                    disabled={deletingId === parentRelationship.id}
                  >
                    <Trash2 size={14} />
                    {deletingId === parentRelationship.id
                      ? "Đang xóa…"
                      : `Xóa ${terms.role("PARENT", person.gender)}`}
                  </button>
                ))}
              </div>
            </>
          ) : props.type === "PARENT_CHILD" && props.parents[0] ? (
            relationshipActions(props.parents[0].relationship)
          ) : props.relationship ? (
            relationshipActions(props.relationship)
          ) : null}
        </footer>
      )}
    </aside>
  );
}
