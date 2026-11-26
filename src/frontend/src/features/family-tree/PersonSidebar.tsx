import type {
  DatePrecision,
  MarriageStatus,
  PersonNode,
  PersonSidebarDetail,
  RelatedPerson,
  PrimitiveRelationship,
} from "@family-tree/shared-types";
import { capitalize } from "@family-tree/shared-types/kinship";
import { Pencil, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";
import { useKinshipTerms } from "../kinship/useKinship";

/** Xưng hô của người xem với người đang mở. linked = tài khoản đã gắn với một hồ sơ trong gia phả. */
export type SidebarKinship = { linked: boolean; isMe: boolean; call: string | null };

const sidebarClass =
  "absolute right-0 bottom-0 left-0 top-[38%] z-10 flex flex-col overflow-hidden rounded-t-2xl border-t border-border-control bg-[#fbfcfb] p-[1.35rem] animate-[drawer-in_0.22s_ease-out] min-[801px]:top-0 min-[801px]:left-auto min-[801px]:w-92 min-[801px]:rounded-none min-[801px]:border-t-0 min-[801px]:border-l min-[801px]:animate-[sidebar-in_0.22s_ease-out]";
const fixedSidebarClass =
  "fixed right-0 bottom-0 left-0 top-[38%] z-40 flex flex-col overflow-hidden rounded-t-2xl border-t border-border-control bg-[#fbfcfb] p-[1.35rem] animate-[drawer-in_0.22s_ease-out] min-[801px]:top-[var(--app-header-h)] min-[801px]:left-auto min-[801px]:w-92 min-[801px]:rounded-none min-[801px]:border-t-0 min-[801px]:border-l min-[801px]:animate-[sidebar-in_0.22s_ease-out]";
const closeButtonClass =
  "absolute top-[0.8rem] right-[0.9rem] grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-[#e6ece8] text-[#314a42]";
const profileClass =
  "px-[1.8rem] pt-[0.8rem] pb-[1.25rem] text-center [&>p]:mt-[0.8rem] [&>p]:mb-[0.35rem] [&>p]:text-[0.67rem] [&>p]:font-bold [&>p]:tracking-[0.12em] [&>p]:text-accent-deep [&>h2]:m-0 [&>h2]:font-display [&>h2]:text-[1.55rem] [&>h2]:font-semibold [&>span]:text-sm [&>span]:text-[#65786e]";
const sectionClass =
  "mt-[1.3rem] [&>h3]:mt-0 [&>h3]:mb-[0.6rem] [&>h3]:font-display [&>h3]:font-semibold [&>p]:leading-[1.55] [&>p]:text-ink-muted";
const treeListClass =
  "grid gap-[0.45rem] [&>a]:rounded-[0.4rem] [&>a]:bg-surface-hover [&>a]:p-[0.65rem] [&>a]:text-[0.82rem] [&>a]:font-bold [&>a]:text-[#47665c] [&>a]:no-underline";
const relationshipListClass =
  "grid gap-0 overflow-hidden rounded-[0.45rem] border border-[#dce5e0] bg-[#f4f7f5]";
const emptyClass = "my-[0.35rem] text-[0.82rem]! text-ink-subtle!";
const genderBorderClass: Record<RelatedPerson["gender"], string> = {
  MALE: "border-l-[#4f8aa5]",
  FEMALE: "border-l-[#b86e8d]",
  OTHER: "border-l-[#7b8e85]",
  UNKNOWN: "border-l-[#7b8e85]",
};

function displayDate(value: string | null, precision: DatePrecision | null) {
  if (!value) return null;
  const date = new Date(value);
  if (precision === "YEAR") return String(date.getUTCFullYear());
  if (precision === "MONTH")
    return `${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC" }).format(date);
}

function age(person: PersonSidebarDetail) {
  if (!person.birthDate) return null;
  const start = new Date(person.birthDate);
  const end = person.deathDate ? new Date(person.deathDate) : new Date();
  let value = end.getUTCFullYear() - start.getUTCFullYear();
  if (
    end.getUTCMonth() < start.getUTCMonth() ||
    (end.getUTCMonth() === start.getUTCMonth() &&
      end.getUTCDate() < start.getUTCDate())
  )
    value--;
  return Math.max(0, value);
}

const statusLabel = (status: MarriageStatus | "CO_PARENT" | null) =>
  status === "MARRIED"
    ? "Kết hôn"
    : status === "DIVORCED"
      ? "Ly hôn"
      : status === "SEPARATED"
        ? "Ly thân"
        : status === "WIDOWED"
          ? "Góa"
          : status === "CO_PARENT"
            ? "Có con chung"
            : "Không rõ";

const genderLabel = (gender: RelatedPerson["gender"]) =>
  gender === "MALE"
    ? "Nam"
    : gender === "FEMALE"
      ? "Nữ"
      : gender === "OTHER"
        ? "Khác"
        : "Chưa rõ";

function PersonButton({
  person,
  onSelect,
  context,
  role,
}: {
  person: RelatedPerson | PersonNode;
  onSelect: (personId: string) => void;
  context?: string;
  role?: string;
}) {
  const year = person.birthDate
    ? new Date(person.birthDate).getUTCFullYear()
    : null;
  const accessibleDetails = [
    role,
    person.preferredName ?? person.fullName,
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
      className={`relative grid w-full min-w-0 cursor-pointer items-center gap-[0.45rem] rounded-none border-0 border-l-[3px] bg-transparent px-[0.7rem] py-[0.48rem] text-left text-ink-strong hover:bg-[#e5ede9] focus-visible:bg-[#e5ede9] focus-visible:outline-none ${genderBorderClass[person.gender]} ${role ? "grid-cols-[4.7rem_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto]"} ${person.isDeceased ? "bg-[repeating-linear-gradient(-45deg,rgba(111,123,117,0.045),rgba(111,123,117,0.045)_5px,transparent_5px,transparent_10px)] text-[#66736d] saturate-[.62]" : ""}`}
      onClick={() => onSelect(person.id)}
      aria-label={accessibleDetails}
    >
      {role && (
        <span className="text-[0.7rem] font-semibold text-ink-subtle">
          {role}
        </span>
      )}
      <span className="grid min-w-0 gap-[0.12rem]">
        <strong className="truncate text-[0.76rem] font-bold text-ink-strong">
          {person.preferredName ?? person.fullName}
        </strong>
        {context && (
          <small className="truncate text-[0.63rem] font-medium text-[#788a81]">
            {context}
          </small>
        )}
      </span>
      <span className="flex shrink-0 items-center justify-end gap-1">
        {year && (
          <small className="text-[0.61rem] font-semibold text-[#60746a] tabular-nums">
            {year}
          </small>
        )}
      </span>
    </button>
  );
}

/** "Bạn gọi là: Chú". Chưa gắn hồ sơ thì giải thích vì sao không có. */
export function KinshipBadge({
  kinship,
  className = "mt-2",
}: {
  kinship: SidebarKinship;
  className?: string;
}) {
  if (kinship.isMe)
    return (
      <div className={className}>
        <span className="inline-flex rounded-full bg-[#e3eee8] px-2.5 py-1 text-xs font-semibold text-[#2f5a4c]">
          Đây là bạn
        </span>
      </div>
    );
  if (!kinship.linked)
    return (
      <div className={`${className} text-xs leading-5 text-ink-subtle`}>
        Tài khoản của bạn chưa gắn với hồ sơ nào trong gia phả này nên chưa tính được cách xưng hô.
      </div>
    );
  if (!kinship.call) return null;
  return (
    <div className={className}>
      <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4e0] px-2.5 py-1 text-xs text-[#7a571e]">
        Bạn gọi là <strong className="font-bold">{capitalize(kinship.call)}</strong>
      </span>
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
    const order = { MALE: 0, FEMALE: 1, OTHER: 2, UNKNOWN: 3 };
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
    <section className={`${sectionClass} pt-[0.3rem]`}>
      <h3>Người thân</h3>
      {parents.length || partnerFamilies.length || children.length ? (
        <div className="overflow-hidden rounded-[0.55rem] border border-[#dce5e0] bg-[#f4f7f5]">
          {parents.map(({ person: parent, parentKind }) => {
            const role = terms.Role("PARENT", parent.gender);
            return (
              <PersonButton
                key={parent.id}
                person={parent}
                onSelect={onSelectPerson}
                role={`${role}${parentKind === "ADOPTIVE" ? " nuôi" : ""}`}
              />
            );
          })}

          {partnerFamilies.length > 0 && (
            <div className="border-t border-[#d9e3dd] pt-[0.15rem]">
              <h4 className="m-0 px-3 pt-[0.65rem] pb-1 text-[0.68rem] tracking-[0.07em] text-[#60746a] uppercase">
                {terms.spouseWord}
              </h4>
              {partnerFamilies.map((family) => (
                <PersonButton
                  key={family.partner!.id}
                  person={family.partner!}
                  onSelect={onSelectPerson}
                  role={statusLabel(family.relationshipStatus)}
                />
              ))}
            </div>
          )}

          {children.length > 0 && (
            <div className="border-t border-[#d9e3dd] pt-[0.15rem]">
              <h4 className="m-0 px-3 pt-[0.65rem] pb-1 text-[0.68rem] tracking-[0.07em] text-[#60746a] uppercase">
                Con cái
              </h4>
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
            </div>
          )}
        </div>
      ) : (
        <p className={emptyClass}>Chưa có thông tin người thân.</p>
      )}
    </section>
  );
}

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
}: {
  treeId: string;
  person?: PersonSidebarDetail;
  loading: boolean;
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  /** Không truyền thì ẩn nút xóa (người xem không có quyền xóa người này). */
  onDelete?: () => void;
  deleting?: boolean;
  placement?: "absolute" | "fixed";
  kinship?: SidebarKinship;
}) {
  const rows = person
    ? [
        ["Tên khác", person.aliases.join(", ")],
        ["Giới tính", genderLabel(person.gender)],
        ["Trạng thái", person.isDeceased ? "Đã mất" : "Còn sống"],
        ["Tuổi", age(person)?.toString()],
        ["Ngày sinh", displayDate(person.birthDate, person.birthDatePrecision)],
        ["Nơi sinh", person.birthPlace],
        ["Ngày mất", displayDate(person.deathDate, person.deathDatePrecision)],
        ["Nơi mất", person.deathPlace],
        ["Quê quán", person.hometown],
        ["Nơi ở", person.currentResidence],
        ["Quốc tịch", person.nationality],
        ["Dân tộc", person.ethnicity],
        ["Tôn giáo", person.religion],
        ["Nghề nghiệp", person.occupation],
      ].filter(([, value]) => Boolean(value))
    : [];

  return (
    <aside
      className={placement === "fixed" ? fixedSidebarClass : sidebarClass}
      aria-label="Thông tin thành viên"
    >
      <button
        className={closeButtonClass}
        type="button"
        onClick={onClose}
        aria-label="Đóng"
      >
        <X size={16} aria-hidden="true" />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        {loading && (
          <div className="grid min-h-60 place-items-center text-ink-muted">
            Đang tải thông tin…
          </div>
        )}
        {!loading && person && (
          <>
            <div className={profileClass}>
              <div className="mx-auto grid size-20 place-items-center overflow-hidden rounded-full bg-[#dbe6e0] font-display text-[2rem] font-semibold text-ink-soft [&_img]:size-full [&_img]:object-cover">
                {person.avatarUrl ? (
                  <img src={person.avatarUrl} alt="" />
                ) : (
                  person.fullName.slice(0, 1)
                )}
              </div>
              <p>THÀNH VIÊN GIA PHẢ</p>
              <h2>
                <small className="font-sans text-sm font-normal text-ink-subtle">
                  #{person.code}
                </small>{" "}
                {person.fullName}
              </h2>
              {person.preferredName && <span>{person.preferredName}</span>}
              {kinship && <KinshipBadge kinship={kinship} />}
            </div>
            <dl className="m-0 border-t border-[#dae3de]">
              {rows.map(([label, value]) => (
                <div
                  className="grid grid-cols-[7rem_1fr] gap-[0.7rem] border-b border-[#e2e8e4] py-[0.65rem]"
                  key={label}
                >
                  <dt className="text-[0.78rem] text-ink-subtle">{label}</dt>
                  <dd className="m-0 text-[0.84rem] font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <FamilyConnections
              person={person}
              onSelectPerson={onSelectPerson}
            />
            {person.biography && (
              <section className={sectionClass}>
                <h3>Tiểu sử</h3>
                <p>{person.biography}</p>
              </section>
            )}
            <section className={sectionClass}>
              <h3>Thuộc các gia phả</h3>
              <div className={treeListClass}>
                {person.visibleTrees.map((tree) => (
                  <Link
                    key={tree.id}
                    to={`/trees/${tree.id}/tree?person=${person.id}`}
                  >
                    {tree.name}
                  </Link>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
      {!loading && person && (
        <footer
          className={`grid shrink-0 gap-2 border-t border-[#dae3de] bg-[#fbfcfb] pt-3 ${onDelete ? "grid-cols-2" : ""}`}
        >
          <Link
            className={`${compactPrimaryButtonClass} px-2 text-center text-sm no-underline`}
            to={`/trees/${treeId}/persons/${person.id}`}
          >
            Xem chi tiết
          </Link>
          {onDelete && (
            <button
              type="button"
              className={`${compactDangerButtonClass} px-2 text-sm`}
              onClick={onDelete}
              disabled={deleting}
            >
              <Trash2 size={16} />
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
  deletingId?: string;
  readOnly?: boolean;
} & (
  | {
      type: "SPOUSE";
      first: PersonNode;
      second: PersonNode;
      status: MarriageStatus | "CO_PARENT";
      children: PersonNode[];
      relationship?: PrimitiveRelationship;
    }
  | {
      type: "PARENT_CHILD";
      parents: Array<{
        person: PersonNode;
        relationship: PrimitiveRelationship;
      }>;
      child: PersonNode;
      birthOrder: number | null;
      relationship?: PrimitiveRelationship;
    }
);

export function RelationshipSidebar(props: RelationshipSidebarProps) {
  const { onClose, onSelectPerson, onEdit, onDelete, deletingId, readOnly } =
    props;
  const terms = useKinshipTerms();
  const relationshipActions = (item: PrimitiveRelationship) => (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        className={`${compactSecondaryButtonClass} min-h-8 flex-1 px-2 py-1 text-xs`}
        onClick={() => onEdit(item)}
        aria-label="Sửa quan hệ"
      >
        <Pencil size={14} /> Sửa quan hệ
      </button>
      <button
        type="button"
        className={`${compactDangerButtonClass} min-h-8 flex-1 px-2 py-1 text-xs`}
        onClick={() => onDelete(item)}
        disabled={deletingId === item.id}
        aria-label="Xóa quan hệ"
      >
        <Trash2 size={14} />
        {deletingId === item.id ? "Đang xóa…" : "Xóa"}
      </button>
    </div>
  );

  return (
    <aside
      className={sidebarClass}
      aria-label="Thông tin mối quan hệ"
    >
      <button
        className={closeButtonClass}
        type="button"
        onClick={onClose}
        aria-label="Đóng"
      >
        <X size={16} aria-hidden="true" />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        <div className={`${profileClass} pt-[2.4rem]`}>
          <p>MỐI QUAN HỆ</p>
          <h2>
            {props.type === "PARENT_CHILD"
              ? terms.typeLabel("PARENT_CHILD")
              : statusLabel(props.status)}
          </h2>
        </div>
        {props.type === "PARENT_CHILD" ? (
          <>
            <section className={sectionClass}>
              <h3>{capitalize(terms.parentWord)}</h3>
              <div className={relationshipListClass}>
                {props.parents.map(({ person, relationship: parentRelationship }) => {
                  const role = terms.Role("PARENT", person.gender);
                  return (
                    <PersonButton
                      key={person.id}
                      person={person}
                      onSelect={onSelectPerson}
                      role={`${role}${parentRelationship.parentKind === "ADOPTIVE" ? " nuôi" : ""}`}
                    />
                  );
                })}
            </div>
          </section>
          <section className={sectionClass}>
            <h3>Con</h3>
            <div className={relationshipListClass}>
              <PersonButton
                person={props.child}
                onSelect={onSelectPerson}
                context={props.birthOrder ? `Thứ tự sinh ${props.birthOrder}` : undefined}
              />
            </div>
          </section>
          </>
        ) : (
          <>
            <section className={sectionClass}>
              <h3>{capitalize(terms.spouseWord)}</h3>
              <div className={relationshipListClass}>
                <PersonButton person={props.first} onSelect={onSelectPerson} />
                <PersonButton person={props.second} onSelect={onSelectPerson} />
              </div>
            </section>
              {props.children.length > 0 && (
              <section className={sectionClass}>
                <h3>Con cái</h3>
                <div className={relationshipListClass}>
                  {props.children.map((child) => (
                    <PersonButton
                      key={child.id}
                      person={child}
                      onSelect={onSelectPerson}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
      {!readOnly && (
        <footer className="grid shrink-0 gap-2 border-t border-[#dae3de] bg-[#fbfcfb] pt-3">
          {props.type === "PARENT_CHILD" && props.parents.length > 1 ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                {props.parents.map(({ person, relationship: parentRelationship }) => {
                  const role = terms.role("PARENT", person.gender);
                  return (
                    <button
                      key={parentRelationship.id}
                      type="button"
                      className={`${compactSecondaryButtonClass} min-h-9 px-2 py-1 text-xs`}
                      onClick={() => onEdit(parentRelationship)}
                    >
                      <Pencil size={14} /> Sửa {role}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {props.parents.map(({ person, relationship: parentRelationship }) => {
                  const role = terms.role("PARENT", person.gender);
                  return (
                    <button
                      key={parentRelationship.id}
                      type="button"
                      className={`${compactDangerButtonClass} min-h-9 px-2 py-1 text-xs`}
                      onClick={() => onDelete(parentRelationship)}
                      disabled={deletingId === parentRelationship.id}
                    >
                      <Trash2 size={14} />
                      {deletingId === parentRelationship.id
                        ? "Đang xóa…"
                        : `Xóa ${role}`}
                    </button>
                  );
                })}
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
