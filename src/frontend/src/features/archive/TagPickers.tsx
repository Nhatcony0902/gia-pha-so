import { CalendarDays, X } from "lucide-react";
import { PersonPicker, type PickablePerson } from "../../components/ui/PersonPicker";
import { Select } from "../../components/ui/Select";
import { formLabelClass } from "../../lib/ui-classes";

export type PickableEvent = { id: string; title: string; startAt: string };

const chipClass =
  "inline-flex max-w-full items-center gap-1 rounded-full bg-neutral-200 py-0.5 pr-1 pl-2.5 text-xs font-semibold text-accent-deep";

/** Chọn nhiều người: chọn trong ô tìm kiếm, hiện thành các thẻ có nút bỏ. */
export function PeopleTagPicker({
  persons,
  value,
  onChange,
  disabled,
  label = "Người trong tư liệu",
}: {
  persons: PickablePerson[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  label?: string;
}) {
  const chosen = value
    .map((id) => persons.find((person) => person.id === id))
    .filter((person): person is PickablePerson => Boolean(person));
  return (
    <div className={formLabelClass}>
      {label}
      <PersonPicker
        label={label}
        persons={persons.filter((person) => !value.includes(person.id))}
        value=""
        disabled={disabled}
        placeholder="Tìm và thêm người…"
        onChange={(id) => id && onChange([...value, id])}
      />
      {chosen.length > 0 && (
        <span className="flex flex-wrap gap-1.5 font-normal">
          {chosen.map((person) => (
            <span key={person.id} className={chipClass}>
              <span className="truncate">
                #{person.code} {person.fullName}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(value.filter((id) => id !== person.id))}
                className="grid size-4 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-current"
                aria-label={`Bỏ ${person.fullName}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

const dateLabel = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** Chọn nhiều sự kiện. */
export function EventTagPicker({
  events,
  value,
  onChange,
  disabled,
}: {
  events: PickableEvent[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const remaining = events.filter((event) => !value.includes(event.id));
  return (
    <div className={formLabelClass}>
      Sự kiện liên quan
      <Select
        label="Thêm sự kiện"
        value=""
        disabled={disabled || !remaining.length}
        onChange={(id) => id && onChange([...value, id])}
        options={[
          {
            value: "",
            label: remaining.length
              ? "Chọn sự kiện…"
              : events.length
                ? "Đã chọn hết sự kiện"
                : "Gia phả chưa có sự kiện",
          },
          ...remaining.map((event) => ({
            value: event.id,
            label: event.title,
            description: dateLabel.format(new Date(event.startAt)),
            icon: CalendarDays,
          })),
        ]}
      />
      {value.length > 0 && (
        <span className="flex flex-wrap gap-1.5 font-normal">
          {value.map((id) => {
            const event = events.find((item) => item.id === id);
            return (
              <span key={id} className={chipClass}>
                <span className="truncate">{event?.title ?? "Sự kiện"}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(value.filter((item) => item !== id))}
                  className="grid size-4 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-current"
                  aria-label={`Bỏ ${event?.title ?? "sự kiện"}`}
                >
                  <X size={12} />
                </button>
              </span>
            );
          })}
        </span>
      )}
    </div>
  );
}
