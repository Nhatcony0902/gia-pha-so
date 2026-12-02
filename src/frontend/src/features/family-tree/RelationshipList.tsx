import type {
  DraftChanges,
  PersonNode,
  PrimitiveRelationship,
} from "@family-tree/shared-types";
import { Columns3, FilterX, ListFilter, Pencil, Trash2 } from "lucide-react";
import { DraftBadge } from "../drafts/DraftBadge";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Avatar } from "../../components/ui/Avatar";
import { SurfaceCard } from "../../components/ui/SurfaceCard";
import { PageHeading } from "../../components/PageHeader";
import {
  ColumnFilterPopup,
  StyledCheckbox,
  type ColumnFilter,
} from "./ListFilterControls";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";
import { capitalize, marriageStatusLabel } from "@family-tree/shared-types/kinship";
import { useKinshipTerms, type KinshipTerms } from "../kinship/useKinship";
import type { SheetData } from "./excel-export";

type Row = {
  relationship: PrimitiveRelationship;
  type: string;
  firstPerson: string;
  secondPerson: string;
  status: string;
  birthOrder: number | null;
  marriageOrder: number | null;
  first?: PersonNode;
  second?: PersonNode;
};
type Key = Exclude<keyof Row, "relationship" | "first" | "second">;
type Column = {
  key: Key;
  label: string;
  default?: boolean;
  enumValues?: Array<[string, string]>;
};
type Filter = ColumnFilter;

/** Cột của bảng. Tên loại quan hệ và trạng thái đi theo bộ xưng hô của người xem. */
function relationshipColumns(terms: KinshipTerms): Column[] {
  const parent = capitalize(terms.parentWord);
  const types = [terms.typeLabel("PARENT_CHILD"), terms.typeLabel("SPOUSE")];
  return [
    {
      key: "type",
      label: "Loại quan hệ",
      default: true,
      enumValues: types.map((value) => [value, value]),
    },
    { key: "firstPerson", label: "Thành viên thứ nhất", default: true },
    { key: "secondPerson", label: "Thành viên thứ hai", default: true },
    {
      key: "status",
      label: "Trạng thái",
      default: true,
      enumValues: [
        `${parent} ruột`,
        `${parent} nuôi`,
        ...Object.values(marriageStatusLabel),
      ].map((value) => [value, value]),
    },
    { key: "birthOrder", label: "Con thứ", default: true },
    { key: "marriageOrder", label: "Lần kết hôn", default: true },
  ];
}

const statusLabel = (relationship: PrimitiveRelationship, terms: KinshipTerms) => {
  if (relationship.type === "PARENT_CHILD")
    return `${capitalize(terms.parentWord)} ${relationship.parentKind === "ADOPTIVE" ? "nuôi" : "ruột"}`;
  return marriageStatusLabel[relationship.marriageStatus ?? "MARRIED"];
};
function buildRows(
  people: Map<string, PersonNode>,
  relationships: PrimitiveRelationship[],
  terms: KinshipTerms,
): Row[] {
  return relationships.map((relationship) => ({
    relationship,
    type: terms.typeLabel(relationship.type),
    firstPerson: people.get(relationship.fromPersonId)?.fullName ?? "Không tìm thấy",
    secondPerson: people.get(relationship.toPersonId)?.fullName ?? "Không tìm thấy",
    status: statusLabel(relationship, terms),
    birthOrder: relationship.birthOrder,
    marriageOrder: relationship.marriageOrder,
    first: people.get(relationship.fromPersonId),
    second: people.get(relationship.toPersonId),
  }));
}

/**
 * Sheet "Quan hệ" của file Excel: mọi quan hệ, theo các cột `keys` (mặc định: mọi cột). Người
 * được ghi kèm mã số ("#8 Nguyễn Văn A") để đối chiếu với sheet Thành viên.
 */
export function relationshipSheet(
  persons: PersonNode[],
  relationships: PrimitiveRelationship[],
  terms: KinshipTerms,
  keys?: Key[],
): SheetData {
  const chosen = relationshipColumns(terms).filter((column) =>
    keys ? keys.includes(column.key) : column.default,
  );
  const people = new Map(persons.map((person) => [person.id, person]));
  const personText = (person: PersonNode | undefined, fallback: string) =>
    person ? `#${person.code} ${person.fullName}` : fallback;
  return {
    name: "Quan hệ",
    headers: chosen.map((column) => column.label),
    rows: buildRows(people, relationships, terms).map((row) =>
      chosen.map((column) => {
        if (column.key === "firstPerson") return personText(row.first, row.firstPerson);
        if (column.key === "secondPerson") return personText(row.second, row.secondPerson);
        const value = valueOf(row, column.key);
        return value === null || value === undefined ? "" : value;
      }),
    ),
  };
}

const valueOf = (row: Row, key: Key) => row[key];const format = (value: unknown, column: Column) => {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
};
const normalizeSearch = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLocaleLowerCase("vi")
    .trim();
const isFilterActive = (filter?: Filter) =>
  Boolean(
    filter?.sort ||
    filter?.mode === "empty" ||
    filter?.mode === "not-empty" ||
    filter?.values?.length ||
    ((filter?.mode ?? "contains") === "contains" && filter?.text?.trim()),
  );
const defaultColumnWidth = (key: Key) =>
  key === "firstPerson" || key === "secondPerson" ? 270 : 180;
const minColumnWidth = (key: Key) =>
  key === "firstPerson" || key === "secondPerson" ? 200 : 120;

function PersonCell({
  person,
  role,
  onSelect,
}: {
  person?: PersonNode;
  role?: string;
  onSelect: (id: string) => void;
}) {
  if (!person) return <span className="text-[#8d3d32]">Không tìm thấy</span>;
  return (
    <button
      type="button"
      onClick={() => onSelect(person.id)}
      className="flex max-w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent p-1 text-left text-ink-strong hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
    >
      <Avatar
        name={person.fullName}
        src={person.avatarUrl}
        gender={person.gender}
        deceased={person.isDeceased}
        size="md"
      />
      <span className="min-w-0">
        <strong className="block truncate">
          <small className="mr-1 font-normal text-ink-subtle">
            #{person.code}
          </small>
          {person.fullName}
        </strong>
        {role && <small className="block text-ink-subtle">{role}</small>}
      </span>
    </button>
  );
}

export function RelationshipList({
  persons,
  relationships,
  deletingId,
  sidebarOpen,
  onSelectPerson,
  onEdit,
  onDelete,
  readOnly = false,
  canEdit,
  draftChanges = null,
  exportRef,
}: {
  /** Đang xem bản nháp: đánh dấu quan hệ Mới / Đã sửa / Sẽ xóa. */
  draftChanges?: DraftChanges | null;
  persons: PersonNode[];
  relationships: PrimitiveRelationship[];
  deletingId?: string;
  sidebarOpen: boolean;
  onSelectPerson: (id: string) => void;
  onEdit: (relationship: PrimitiveRelationship) => void;
  onDelete: (relationship: PrimitiveRelationship) => void;
  readOnly?: boolean;
  /** Quan hệ nào người xem sửa được. Không truyền: sửa được tất cả. */
  canEdit?: (relationship: PrimitiveRelationship) => boolean;
  /** Gắn hàm tạo sheet Excel: mọi quan hệ, chỉ gồm các cột đang bật. */
  exportRef?: MutableRefObject<(() => SheetData) | null>;
}) {
  const terms = useKinshipTerms();
  const columns = useMemo(() => relationshipColumns(terms), [terms]);
  const people = useMemo(
    () => new Map(persons.map((person) => [person.id, person])),
    [persons],
  );
  const sourceRows = useMemo<Row[]>(
    () => buildRows(people, relationships, terms),
    [people, relationships, terms],
  );
  const [visible, setVisible] = useState<Key[]>(
    columns.filter((column) => column.default).map((column) => column.key),
  );
  const [draftVisible, setDraftVisible] = useState<Key[]>(visible);
  const [filters, setFilters] = useState<Partial<Record<Key, Filter>>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [columnWidths, setColumnWidths] = useState<Record<Key, number>>(
    () =>
      Object.fromEntries(
        columns.map((column) => [column.key, defaultColumnWidth(column.key)]),
      ) as Record<Key, number>,
  );
  const popupRef = useRef<HTMLDivElement>(null);
  const resizingColumn = useRef<{
    key: Key;
    startX: number;
    startWidth: number;
  } | null>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!popupRef.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const activeColumns = columns.filter((column) =>
    visible.includes(column.key),
  );
  const activeFilterCount = columns.filter((column) =>
    isFilterActive(filters[column.key]),
  ).length;
  useEffect(() => {
    if (!exportRef) return;
    exportRef.current = () => relationshipSheet(persons, relationships, terms, visible);
    return () => {
      exportRef.current = null;
    };
  }, [exportRef, persons, relationships, terms, visible]);
  const rows = useMemo(() => {
    let result = [...sourceRows];
    for (const column of columns) {
      const filter = filters[column.key];
      if (!filter) continue;
      result = result.filter((row) => {
        const raw = valueOf(row, column.key);
        const empty = raw === null || raw === undefined || raw === "";
        if (filter.values?.length && !filter.values.includes(String(raw)))
          return false;
        if (filter.mode === "empty") return empty;
        if (filter.mode === "not-empty") return !empty;
        if ((filter.mode ?? "contains") === "contains" && filter.text)
          return normalizeSearch(raw).includes(normalizeSearch(filter.text));
        return true;
      });
    }
    const sorted = columns.find((column) => filters[column.key]?.sort);
    if (sorted) {
      const direction = filters[sorted.key]!.sort === "asc" ? 1 : -1;
      result.sort(
        (left, right) =>
          String(valueOf(left, sorted.key) ?? "").localeCompare(
            String(valueOf(right, sorted.key) ?? ""),
            "vi",
            { numeric: true },
          ) * direction,
      );
    }
    return result;
  }, [columns, filters, sourceRows]);
  const tableWidth =
    64 +
    activeColumns.reduce(
      (total, column) => total + columnWidths[column.key],
      0,
    ) +
    190;

  return (
    <section
      className={`min-h-0 overflow-hidden bg-surface-page p-4 transition-[margin-right] duration-250 md:p-6 ${sidebarOpen ? "min-[801px]:mr-92" : ""}`}
      aria-label="Danh sách quan hệ"
    >
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[95rem] flex-col">
        <PageHeading title="Danh sách quan hệ">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="relative"
              ref={open === "columns" ? popupRef : undefined}
            >
              <button
                type="button"
                onClick={() => {
                  if (open === "columns") return setOpen(null);
                  setDraftVisible(visible);
                  setOpen("columns");
                }}
                className={compactSecondaryButtonClass}
              >
                <Columns3 size={17} /> Chọn cột
              </button>
              {open === "columns" && (
                <div className="absolute top-full right-0 z-30 mt-2 flex max-h-96 w-72 flex-col rounded-xl border border-border-control bg-white p-2">
                  <div className="grid min-h-0 gap-1 overflow-auto">
                    <StyledCheckbox
                      className="rounded-lg px-2 py-2 text-sm font-bold hover:bg-surface-hover"
                      checked={draftVisible.length === columns.length}
                      indeterminate={
                        draftVisible.length > 0 &&
                        draftVisible.length < columns.length
                      }
                      onChange={() =>
                        setDraftVisible(
                          draftVisible.length === columns.length
                            ? []
                            : columns.map((column) => column.key),
                        )
                      }
                      label="Chọn tất cả"
                    />
                    {columns.map((column) => (
                      <StyledCheckbox
                        key={column.key}
                        className="rounded-lg px-2 py-2 text-sm hover:bg-surface-hover"
                        checked={draftVisible.includes(column.key)}
                        onChange={() =>
                          setDraftVisible((current) =>
                            current.includes(column.key)
                              ? current.filter((key) => key !== column.key)
                              : [...current, column.key],
                          )
                        }
                        label={column.label}
                      />
                    ))}
                  </div>
                  <div className="mt-2 flex justify-end border-t border-neutral-250 pt-2">
                    <button
                      type="button"
                      className={compactPrimaryButtonClass}
                      onClick={() => {
                        setVisible(draftVisible);
                        setFilters((current) => {
                          const next = { ...current };
                          for (const column of columns)
                            if (!draftVisible.includes(column.key))
                              delete next[column.key];
                          return next;
                        });
                        setOpen(null);
                      }}
                    >
                      Áp dụng
                    </button>
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => {
                setFilters({});
                setOpen(null);
              }}
              aria-label={`Xóa tất cả bộ lọc; ${activeFilterCount} bộ lọc đang áp dụng`}
            >
              <FilterX size={16} /> Xóa bộ lọc ({activeFilterCount})
            </button>
          </div>
        </PageHeading>
        <SurfaceCard as="div" variant="table">
          <table
            className="table-fixed border-collapse text-left text-sm"
            style={{ width: "100%", minWidth: tableWidth }}
          >
            <colgroup>
              <col style={{ width: 64 }} />
              {activeColumns.map((column) => (
                <col
                  key={column.key}
                  style={{ width: columnWidths[column.key] }}
                />
              ))}
              <col style={{ width: 190 }} />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-surface-raised text-ink-strong">
              <tr>
                <th className="w-16 px-4 py-3 text-center">STT</th>
                {activeColumns.map((column) => (
                  <th
                    key={column.key}
                    className="relative border-l border-border-default px-4 py-3"
                  >
                    <span className="flex min-w-0 items-center justify-between gap-2 pr-1">
                      <span className="min-w-0 truncate" title={column.label}>
                        {column.label}
                      </span>
                      <button
                        type="button"
                        aria-label={`Lọc cột ${column.label}`}
                        onClick={() =>
                          setOpen(open === column.key ? null : column.key)
                        }
                        className={`grid size-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent hover:bg-white ${isFilterActive(filters[column.key]) ? "text-accent-deep" : "text-neutral-800"}`}
                      >
                        <ListFilter size={15} />
                      </button>
                    </span>
                    <button
                      type="button"
                      aria-label={`Thay đổi độ rộng cột ${column.label}`}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        resizingColumn.current = {
                          key: column.key,
                          startX: event.clientX,
                          startWidth: columnWidths[column.key],
                        };
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onPointerMove={(event) => {
                        const resize = resizingColumn.current;
                        if (!resize || resize.key !== column.key) return;
                        setColumnWidths((current) => ({
                          ...current,
                          [column.key]: Math.max(
                            minColumnWidth(column.key),
                            resize.startWidth + event.clientX - resize.startX,
                          ),
                        }));
                      }}
                      onPointerUp={() => (resizingColumn.current = null)}
                      onLostPointerCapture={() =>
                        (resizingColumn.current = null)
                      }
                      className="absolute top-0 right-0 z-10 h-full w-2 cursor-col-resize touch-none border-0 bg-transparent p-0 after:absolute after:top-1/4 after:right-0.5 after:h-1/2 after:w-px after:bg-neutral-600 hover:after:bg-focus"
                    />
                    {open === column.key && (
                      <ColumnFilterPopup
                        column={column}
                        value={filters[column.key] ?? {}}
                        onChange={(value) =>
                          setFilters((current) => {
                            const next = { ...current };
                            if (!isFilterActive(value)) delete next[column.key];
                            else next[column.key] = value;
                            if (value.sort)
                              for (const other of columns) {
                                if (other.key === column.key) continue;
                                const otherFilter = next[other.key];
                                if (!otherFilter?.sort) continue;
                                const withoutSort = { ...otherFilter };
                                delete withoutSort.sort;
                                if (isFilterActive(withoutSort))
                                  next[other.key] = withoutSort;
                                else delete next[other.key];
                              }
                            return next;
                          })
                        }
                        onClose={() => setOpen(null)}
                        popupRef={popupRef}
                      />
                    )}
                  </th>
                ))}
                {!readOnly && (
                  <th className="border-l border-border-default px-4 py-3 text-right">
                    Thao tác
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr
                  key={row.relationship.id}
                  className="border-t border-neutral-300 hover:bg-neutral-150"
                >
                  <td className="px-4 py-3 text-center tabular-nums text-ink-subtle">
                    <span className="grid justify-items-center gap-1">
                      {index + 1}
                      {draftChanges?.relationships[row.relationship.id] && (
                        <DraftBadge mark={draftChanges.relationships[row.relationship.id]!.mark} />
                      )}
                    </span>
                  </td>
                  {activeColumns.map((column) => (
                    <td
                      key={column.key}
                      className={`min-w-0 overflow-hidden border-l border-neutral-150 px-4 py-3 ${draftChanges?.relationships[row.relationship.id]?.mark === "REMOVED" ? "line-through decoration-[#c0392b] opacity-70" : draftChanges?.relationships[row.relationship.id]?.fields.includes(column.key === "status" ? "marriageStatus" : column.key) ? "bg-[#fff6e6]" : ""}`}
                    >
                      {column.key === "firstPerson" ? (
                        <PersonCell
                          person={row.first}
                          role={
                            row.relationship.type === "PARENT_CHILD"
                              ? terms.Role("PARENT", row.first?.gender ?? "UNKNOWN")
                              : undefined
                          }
                          onSelect={onSelectPerson}
                        />
                      ) : column.key === "secondPerson" ? (
                        <PersonCell
                          person={row.second}
                          role={
                            row.relationship.type === "PARENT_CHILD"
                              ? terms.Role("CHILD", row.second?.gender ?? "UNKNOWN")
                              : undefined
                          }
                          onSelect={onSelectPerson}
                        />
                      ) : (
                        <span className="block truncate">
                          {format(valueOf(row, column.key), column)}
                        </span>
                      )}
                    </td>
                  ))}
                  {!readOnly && !(canEdit?.(row.relationship) ?? true) && (
                    <td className="border-l border-neutral-150 px-4 py-3 text-right text-xs text-ink-subtle">
                      Ngoài phạm vi
                    </td>
                  )}
                  {!readOnly && (canEdit?.(row.relationship) ?? true) && (
                    <td className="border-l border-neutral-150 px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className={compactSecondaryButtonClass}
                          onClick={() => onEdit(row.relationship)}
                        >
                          <Pencil size={15} /> Sửa
                        </button>
                        <button
                          type="button"
                          className={compactDangerButtonClass}
                          disabled={deletingId === row.relationship.id}
                          onClick={() => onDelete(row.relationship)}
                        >
                          <Trash2 size={15} />
                          {deletingId === row.relationship.id
                            ? "Đang xóa…"
                            : "Xóa"}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <div className="p-12 text-center text-ink-subtle">
              {relationships.length
                ? "Không có quan hệ phù hợp với bộ lọc."
                : "Gia phả chưa có quan hệ nào."}
            </div>
          )}
        </SurfaceCard>
      </div>
    </section>
  );
}
