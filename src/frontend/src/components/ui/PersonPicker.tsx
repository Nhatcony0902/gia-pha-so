import type { DeathDate, Gender, PartialDate } from "@family-tree/shared-types";
import { deathDateSolar } from "@family-tree/shared-types/person";
import { ChevronDown, Search, UserRound, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "./Avatar";
import { CodeBadge } from "./Badge";
import { usePopover } from "./usePopover";

export type PickablePerson = {
  id: string;
  code: number;
  fullName: string;
  gender: Gender;
  avatarUrl: string | null;
  birthDate?: PartialDate | null;
  deathDate?: DeathDate | null;
  isDeceased?: boolean;
};

/** Bỏ dấu để tìm "le dinh" ra "Lê Đình". */
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLocaleLowerCase("vi");

const lifespan = (person: PickablePerson) => {
  const year = (value?: PartialDate | null) => (value ? String(value.year) : null);
  const birth = year(person.birthDate);
  const death = year(deathDateSolar(person.deathDate ?? null));
  if (!birth && !death) return person.isDeceased ? "Đã mất" : "";
  return `${birth ?? "?"}${person.isDeceased || death ? ` – ${death ?? "?"}` : ""}`;
};

function PersonRow({ person }: { person: PickablePerson }) {
  const years = lifespan(person);
  return (
    <>
      <Avatar name={person.fullName} src={person.avatarUrl} gender={person.gender} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <CodeBadge code={person.code} />
          <span className="truncate font-semibold text-ink">{person.fullName}</span>
        </span>
        {years && <span className="block text-xs text-ink-subtle">{years}</span>}
      </span>
    </>
  );
}

/**
 * Ô chọn một người trong gia phả: tìm theo tên (không dấu) hoặc mã số,
 * mỗi dòng có ảnh, tên, mã và năm sinh – mất để phân biệt người trùng tên.
 */
export function PersonPicker({
  persons,
  value,
  onChange,
  placeholder = "Chọn người",
  label,
  allowClear,
  disabled,
  emptyText = "Không có người phù hợp",
}: {
  persons: PickablePerson[];
  value: string;
  onChange: (personId: string) => void;
  placeholder?: string;
  /** Nhãn cho trình đọc màn hình. */
  label: string;
  allowClear?: boolean;
  disabled?: boolean;
  emptyText?: string;
}) {
  const { open, setOpen, anchorRef, panelRef, style } = usePopover(360);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listId = useId();
  const selected = persons.find((person) => person.id === value);
  const matches = useMemo(() => {
    const keyword = normalize(query.trim().replace(/^#/, ""));
    if (!keyword) return persons;
    return persons.filter(
      (person) =>
        normalize(person.fullName).includes(keyword) ||
        String(person.code) === keyword,
    );
  }, [persons, query]);
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);
  // Danh sách trống (không có ô tìm để bắt phím): Esc vẫn đóng được.
  useEffect(() => {
    if (!open || persons.length) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      anchorRef.current?.focus();
    };
    document.addEventListener("keydown", onEscape, true);
    return () => document.removeEventListener("keydown", onEscape, true);
  }, [open, persons.length, setOpen, anchorRef]);
  useEffect(() => setActive(0), [query]);

  const choose = (person: PickablePerson | undefined) => {
    if (!person) return;
    onChange(person.id);
    setOpen(false);
    anchorRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) =>
        matches.length ? (index + step + matches.length) % matches.length : 0,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(matches[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.nativeEvent.stopPropagation();
      setOpen(false);
      anchorRef.current?.focus();
    }
  };
  useEffect(() => {
    panelRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active, panelRef]);

  return (
    <>
      <div className="relative">
        <button
          ref={anchorRef}
          type="button"
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen(!open)}
          onKeyDown={(event) => {
            if (!open && (event.key === "ArrowDown" || event.key === "Enter")) {
              event.preventDefault();
              setOpen(true);
            }
          }}
          className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-control border border-border-control bg-surface px-3 py-1.5 text-left text-sm transition-colors hover:not-disabled:border-focus focus:border-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${open ? "border-focus" : ""}`}
        >
          {selected ? (
            <PersonRow person={selected} />
          ) : (
            <>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-neutral-150 text-ink-subtle">
                <UserRound size={16} />
              </span>
              <span className="flex-1 text-ink-subtle">{placeholder}</span>
            </>
          )}
          {/* Chừa chỗ cho nút bỏ chọn (nằm đè lên, ngay trái mũi tên) để tên không chạy dưới nút. */}
          {allowClear && selected && !disabled && <span aria-hidden="true" className="w-6 shrink-0" />}
          <ChevronDown
            size={16}
            className={`shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
        {allowClear && selected && !disabled && (
          <button
            type="button"
            aria-label="Bỏ chọn"
            onClick={() => onChange("")}
            // Mũi tên cách mép phải 12px (px-3), rộng 16px, cách ô chừa chỗ 10px (gap-2.5): nút nằm đúng ô đó.
            className="absolute top-1/2 right-[38px] grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-neutral-150 text-ink-muted hover:bg-neutral-300"
          >
            <X size={13} />
          </button>
        )}
      </div>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={{ ...style, minWidth: 280 }}
            className="z-[95] flex flex-col overflow-hidden rounded-xl border border-border-default bg-white shadow-[0_12px_32px_rgba(16,40,33,0.18)]"
          >
            {/* Không có ai để chọn thì không cần ô tìm. */}
            {persons.length > 0 && (
            <label className="relative block shrink-0 border-b border-border-default p-2">
              <span className="sr-only">Tìm theo tên hoặc mã</span>
              <Search
                size={15}
                className="pointer-events-none absolute top-1/2 left-4.5 -translate-y-1/2 text-ink-subtle"
              />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Tìm tên hoặc mã số (vd. 12)…"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
                className="w-full rounded-lg border border-border-control bg-surface-soft py-2 pr-3 pl-8 text-sm outline-none focus:border-focus"
              />
            </label>
            )}
            <div id={listId} role="listbox" aria-label={label} className="min-h-0 overflow-y-auto p-1">
              {matches.map((person, index) => (
                <button
                  key={person.id}
                  id={`${listId}-${index}`}
                  data-index={index}
                  type="button"
                  role="option"
                  aria-selected={person.id === value}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(person)}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 px-2 py-1.5 text-left text-sm ${index === active ? "bg-surface-hover" : "bg-transparent"} ${person.id === value ? "ring-1 ring-focus" : ""}`}
                >
                  <PersonRow person={person} />
                </button>
              ))}
              {!matches.length && (
                <p className="m-0 px-3 py-6 text-center text-sm text-ink-subtle">
                  {emptyText}
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
