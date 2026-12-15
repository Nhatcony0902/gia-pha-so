import type {
  DeathCalendar,
  DeathDate,
  Gender,
  GeoPoint,
  PartialDate,
  PersonPrivacyField,
  PersonProfileFields,
  PersonUpdateInput,
} from "@family-tree/shared-types";
import {
  convertDeathDate,
  daysInMonth,
  DEATH_PRIVACY_FIELDS,
  deathCalendarLabel,
  deathDateError,
  deathDateSolar,
  DEFAULT_DEATH_CALENDAR,
  formatDeathDate,
  formatLunar,
  formatPartialDate,
  LUNAR_MONTH_MAX_DAYS,
  lunarAnniversaryOf,
  lunarToSolar,
  partialDateError,
} from "@family-tree/shared-types/person";
import {
  BookOpenText,
  CircleDot,
  CircleHelp,
  Contact,
  Flower2,
  Globe,
  HeartPulse,
  IdCard,
  Lock,
  MapPin,
  MapPinned,
  Mars,
  Moon,
  Sun,
  Venus,
  Check,
  LoaderCircle,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { RequiredMark } from "../../components/ui/RequiredMark";
import { Select } from "../../components/ui/Select";
import { googleMapsSearchUrl } from "../location/geo";
import { LocationMap } from "../location/LocationMap";
import { LocationPicker } from "../location/LocationPicker";
import { MapLink } from "../location/MapLink";
import { CardHeader } from "../overview/CardHeader";
import { SENSITIVE_FIELDS } from "../sharing/person-fields";
import { AiAssistButton } from "../ai-assist/AiAssistButton";
import { personContext } from "../ai-assist/assist-context";
import {
  formInputClass,
  formLabelClass,
  formTextareaClass,
  surfaceCardClass,
} from "../../lib/ui-classes";

/**
 * Form hồ sơ người, dùng chung cho trang thành viên trong gia phả và trang cá nhân của tài khoản.
 * Năm nhóm: thông tin cơ bản, thông tin khi đã mất (chỉ hiện khi đã mất), liên hệ, tiểu sử.
 * Ảnh đại diện do trang chứa form quản lý. `toProfileForm` và `toProfilePayload` đổi qua lại với API.
 */

/**
 * Ngày đang nhập: ba ô năm, tháng, ngày (chuỗi để giữ đúng thứ người dùng gõ). Nhập năm trước,
 * rồi tháng, rồi ngày. Chỉ có năm thì là "chỉ năm", có năm và tháng thì là "năm và tháng".
 */
export type DateFormValue = { year: string; month: string; day: string };

/** Ngày mất: như ngày sinh, kèm lịch (âm hoặc dương) và tháng nhuận (âm lịch). */
export type DeathFormValue = DateFormValue & { calendar: DeathCalendar; leap: boolean };

export type ProfileFormState = {
  fullName: string;
  preferredName: string;
  /** Rỗng khi chưa chọn: giới tính không có giá trị mặc định. */
  gender: Gender | "";
  isDeceased: boolean;
  birthDate: DateFormValue;
  birthPlace: string;
  hometown: string;
  title: string;
  occupation: string;
  deathDate: DeathFormValue;
  deathPlace: string;
  burialPlace: string;
  phone: string;
  email: string;
  address: string;
  /** Vị trí của địa chỉ trên bản đồ (không bắt buộc). */
  addressLocation: GeoPoint | null;
  biography: string;
  /**
   * Đã dùng bản AI viết cho ô tiểu sử của một thành viên (LMS-015): lưu thì gắn nhãn "AI tạo".
   * Không đặt là không đổi nhãn đang có.
   */
  biographyAiGenerated?: boolean;
  notes: string;
  avatarUrl: string | null;
  avatarPublicId: string | null;
  privateFields: PersonPrivacyField[];
};

type TextKey =
  | "fullName"
  | "preferredName"
  | "birthPlace"
  | "hometown"
  | "title"
  | "occupation"
  | "deathPlace"
  | "burialPlace"
  | "phone"
  | "email"
  | "address"
  | "biography"
  | "notes";

type Field =
  | { kind: "text" | "textarea" | "email"; key: TextKey; label: string; span?: boolean }
  | { kind: "gender" | "status" | "birthDate" | "deathDate" | "address"; key: string; label: string; span?: boolean };

export type SectionId = "basic" | "death" | "contact" | "story";

type Section = { id: SectionId; title: string; fields: Field[] };

/** Trường chọn được Công khai/Riêng tư ứng với một ô của form. Không có thì luôn công khai. */
const PRIVACY_OF: Record<string, PersonPrivacyField> = {
  birthDate: "birthDate",
  birthPlace: "birthPlace",
  hometown: "hometown",
  title: "title",
  occupation: "occupation",
  deathDate: "deathDate",
  deathPlace: "deathPlace",
  burialPlace: "burialPlace",
  phone: "phone",
  address: "address",
  biography: "biography",
  notes: "notes",
};

const REQUIRED = new Set(["fullName", "gender", "isDeceased"]);

/** Biểu tượng đầu thẻ của từng nhóm. */
const sectionIcon: Record<SectionId, LucideIcon> = {
  basic: IdCard,
  death: Flower2,
  contact: Contact,
  story: BookOpenText,
};

export const profileSections: Section[] = [
  {
    id: "basic",
    title: "Thông tin cơ bản",
    fields: [
      { kind: "text", key: "fullName", label: "Họ và tên" },
      { kind: "text", key: "preferredName", label: "Tên thường gọi" },
      { kind: "gender", key: "gender", label: "Giới tính" },
      { kind: "status", key: "isDeceased", label: "Trạng thái" },
      { kind: "birthDate", key: "birthDate", label: "Ngày sinh", span: true },
      { kind: "text", key: "birthPlace", label: "Nơi sinh" },
      { kind: "text", key: "hometown", label: "Quê quán" },
      { kind: "text", key: "title", label: "Chức danh" },
      { kind: "text", key: "occupation", label: "Nghề nghiệp" },
    ],
  },
  {
    id: "death",
    title: "Thông tin khi đã mất",
    fields: [
      { kind: "deathDate", key: "deathDate", label: "Ngày mất", span: true },
      { kind: "text", key: "deathPlace", label: "Nơi mất" },
      { kind: "text", key: "burialPlace", label: "Nơi an táng" },
    ],
  },
  {
    id: "contact",
    title: "Liên hệ",
    fields: [
      { kind: "text", key: "phone", label: "Số điện thoại" },
      { kind: "email", key: "email", label: "Email" },
      { kind: "address", key: "address", label: "Địa chỉ", span: true },
    ],
  },
  {
    id: "story",
    title: "Tiểu sử và ghi chú",
    fields: [
      { kind: "textarea", key: "biography", label: "Tiểu sử", span: true },
      { kind: "textarea", key: "notes", label: "Ghi chú", span: true },
    ],
  },
];

const emptyDate = (): DateFormValue => ({ year: "", month: "", day: "" });
const emptyDeath = (): DeathFormValue => ({
  ...emptyDate(),
  calendar: DEFAULT_DEATH_CALENDAR,
  leap: false,
});

const partsToForm = (date: PartialDate | null): DateFormValue =>
  date
    ? {
        year: String(date.year),
        month: date.month === null ? "" : String(date.month),
        day: date.day === null ? "" : String(date.day),
      }
    : emptyDate();

const deathToForm = (value: DeathDate | null): DeathFormValue =>
  value
    ? { ...partsToForm(value.date), calendar: value.calendar, leap: value.leap }
    : emptyDeath();

const isBlankDate = (value: DateFormValue) =>
  !value.year.trim() && !value.month.trim() && !value.day.trim();

const toInt = (text: string) => {
  const trimmed = text.trim();
  return trimmed ? Number(trimmed) : null;
};

/** Năm, tháng, ngày từ form. Phần nào trống thì là chưa biết; thiếu phần đứng trước thì báo lỗi. */
function formToParts(value: DateFormValue, label: string) {
  const year = toInt(value.year);
  const month = toInt(value.month);
  const day = toInt(value.day);
  if (year === null) return { parts: null, error: `${label} cần có năm` };
  if (month === null && day !== null) return { parts: null, error: `${label} có ngày thì phải có tháng` };
  return { parts: { year, month, day }, error: null };
}

export function formToDate(
  value: DateFormValue,
  label: string,
): { date: PartialDate | null; error: string | null } {
  if (isBlankDate(value)) return { date: null, error: null };
  const { parts, error } = formToParts(value, label);
  if (!parts) return { date: null, error };
  const invalid = partialDateError(parts, label);
  return invalid ? { date: null, error: invalid } : { date: parts, error: null };
}

export function formToDeathDate(value: DeathFormValue): {
  date: DeathDate | null;
  error: string | null;
} {
  if (isBlankDate(value)) return { date: null, error: null };
  const { parts, error } = formToParts(value, "Ngày mất");
  if (!parts) return { date: null, error };
  const date: DeathDate = {
    calendar: value.calendar,
    date: parts,
    leap: value.calendar === "LUNAR" && parts.month !== null && value.leap,
  };
  const invalid = deathDateError(date, "Ngày mất");
  return invalid ? { date: null, error: invalid } : { date, error: null };
}

export const toProfileForm = (
  person: Omit<PersonProfileFields, "gender"> & {
    gender: Gender | null;
    avatarPublicId?: string | null;
    privateFields?: PersonPrivacyField[] | null;
  },
): ProfileFormState => ({
  fullName: person.fullName,
  preferredName: person.preferredName ?? "",
  gender: person.gender ?? "",
  isDeceased: person.isDeceased,
  birthDate: partsToForm(person.birthDate),
  birthPlace: person.birthPlace ?? "",
  hometown: person.hometown ?? "",
  title: person.title ?? "",
  occupation: person.occupation ?? "",
  deathDate: deathToForm(person.deathDate),
  deathPlace: person.deathPlace ?? "",
  burialPlace: person.burialPlace ?? "",
  phone: person.phone ?? "",
  email: person.email ?? "",
  address: person.address ?? "",
  addressLocation: person.addressLocation ?? null,
  biography: person.biography ?? "",
  notes: person.notes ?? "",
  avatarUrl: person.avatarUrl,
  avatarPublicId: person.avatarPublicId ?? null,
  privateFields: person.privateFields ?? [],
});

export const emptyProfileForm = (): ProfileFormState => ({
  fullName: "",
  preferredName: "",
  gender: "",
  isDeceased: false,
  birthDate: emptyDate(),
  birthPlace: "",
  hometown: "",
  title: "",
  occupation: "",
  deathDate: emptyDeath(),
  deathPlace: "",
  burialPlace: "",
  phone: "",
  email: "",
  address: "",
  addressLocation: null,
  biography: "",
  notes: "",
  avatarUrl: null,
  avatarPublicId: null,
  privateFields: [...SENSITIVE_FIELDS],
});

const text = (value: string) => (value.trim() ? value.trim() : null);

/** Còn thông tin về mất nào đang nhập không (để hỏi trước khi chuyển về Còn sống). */
const hasDeathInfo = (form: ProfileFormState) =>
  !isBlankDate(form.deathDate) || Boolean(form.deathPlace.trim() || form.burialPlace.trim());

/** Dữ liệu gửi lên API. Dữ liệu chưa hợp lệ thì báo lỗi bằng `Error` (trang hiện thông báo). */
export function toProfilePayload(form: ProfileFormState): PersonUpdateInput {
  if (!form.fullName.trim()) throw new Error("Họ và tên không được để trống");
  if (!form.gender) throw new Error("Hãy chọn giới tính: Nam, Nữ hoặc Khác");
  const birth = formToDate(form.birthDate, "Ngày sinh");
  if (birth.error) throw new Error(birth.error);
  const death = form.isDeceased ? formToDeathDate(form.deathDate) : { date: null, error: null };
  if (death.error) throw new Error(death.error);
  return {
    fullName: form.fullName.trim(),
    preferredName: text(form.preferredName),
    gender: form.gender,
    isDeceased: form.isDeceased,
    birthDate: birth.date,
    birthPlace: text(form.birthPlace),
    hometown: text(form.hometown),
    title: text(form.title),
    occupation: text(form.occupation),
    // Người còn sống: không có thông tin về mất.
    deathDate: death.date,
    deathPlace: form.isDeceased ? text(form.deathPlace) : null,
    burialPlace: form.isDeceased ? text(form.burialPlace) : null,
    phone: text(form.phone),
    email: text(form.email),
    address: text(form.address),
    addressLocation: form.addressLocation,
    biography: text(form.biography),
    ...(form.biographyAiGenerated !== undefined
      ? { biographyAiGenerated: form.biographyAiGenerated }
      : {}),
    notes: text(form.notes),
    avatarUrl: form.avatarUrl || null,
    avatarPublicId: form.avatarPublicId || null,
    privateFields: form.privateFields,
  };
}

type Confirm = (title: string, message: string) => Promise<boolean>;

/** Đổi một trường giữa Công khai và Riêng tư. */
export function togglePrivateField(
  key: PersonPrivacyField,
  setForm: Dispatch<SetStateAction<ProfileFormState>>,
) {
  setForm((value) => ({
    ...value,
    privateFields: value.privateFields.includes(key)
      ? value.privateFields.filter((item) => item !== key)
      : [...value.privateFields, key],
  }));
}

/** Nút Công khai/Riêng tư cạnh tên trường, cho người sửa được hồ sơ. */
function PrivacyToggle({
  privacyKey,
  privateFields,
  editing,
  onToggle,
}: {
  privacyKey: PersonPrivacyField;
  privateFields: PersonPrivacyField[];
  editing: boolean;
  onToggle: (key: PersonPrivacyField) => void;
}) {
  const isPrivate = privateFields.includes(privacyKey);
  return (
    <button
      type="button"
      disabled={!editing}
      onClick={(event) => {
        event.preventDefault();
        onToggle(privacyKey);
      }}
      title={
        isPrivate
          ? "Riêng tư: chỉ người sửa được hồ sơ thấy. Bấm để công khai."
          : "Công khai: mọi thành viên của gia phả đều thấy. Bấm để chuyển sang riêng tư."
      }
      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border-0 px-2 py-0.5 text-xs font-semibold disabled:cursor-default ${isPrivate ? "bg-[#fff1df] text-[#8a5a1c]" : "bg-neutral-200 text-accent-deep"}`}
    >
      {isPrivate ? <Lock size={13} /> : <Globe size={13} />}
      {isPrivate ? "Riêng tư" : "Công khai"}
    </button>
  );
}

const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

/**
 * Ba ô Năm, Tháng, Ngày nằm ngang, nhập theo thứ tự: chưa có năm thì chưa chọn được tháng,
 * chưa có tháng thì chưa chọn được ngày. `maxDay` là số ngày của tháng đang chọn.
 */
function DatePartsInput({
  value,
  label,
  disabled,
  maxDay,
  onChange,
  leading,
}: {
  value: DateFormValue;
  label: string;
  disabled: boolean;
  maxDay: number;
  onChange: (value: DateFormValue) => void;
  /** Ô đứng trước ba ô ngày trên cùng một hàng (chọn âm/dương lịch của ngày mất). */
  leading?: ReactNode;
}) {
  const hasYear = Boolean(value.year.trim());
  const hasMonth = hasYear && Boolean(value.month);
  return (
    <span
      className={`grid items-center gap-2 ${leading ? "grid-cols-[auto_repeat(3,minmax(0,1fr))]" : "grid-cols-3"}`}
    >
      {leading}
      <input
        type="number"
        inputMode="numeric"
        aria-label={`Năm ${label.toLowerCase()}`}
        placeholder="Năm"
        min={1}
        max={9999}
        className={formInputClass}
        disabled={disabled}
        value={value.year}
        onChange={(event) => {
          const year = event.target.value;
          // Xóa năm thì xóa luôn tháng và ngày.
          onChange(year.trim() ? { ...value, year } : emptyDate());
        }}
      />
      <Select
        label={`Tháng ${label.toLowerCase()}`}
        disabled={disabled || !hasYear}
        value={value.month}
        onChange={(month) => onChange({ ...value, month, day: month ? value.day : "" })}
        options={[
          { value: "", label: "Tháng" },
          ...range(12).map((month) => ({ value: String(month), label: `Tháng ${month}` })),
        ]}
      />
      <Select
        label={`Ngày ${label.toLowerCase()}`}
        disabled={disabled || !hasMonth}
        value={value.day && Number(value.day) <= maxDay ? value.day : ""}
        onChange={(day) => onChange({ ...value, day })}
        options={[
          { value: "", label: "Ngày" },
          ...range(maxDay).map((day) => ({ value: String(day), label: `Ngày ${day}` })),
        ]}
      />
    </span>
  );
}

const ErrorText = ({ error }: { error: string | null }) =>
  error ? <span className="text-xs font-semibold text-[#b5412f]">{error}</span> : null;

/** Ngày sinh (dương lịch). */
function BirthDateInput({
  value,
  disabled,
  onChange,
}: {
  value: DateFormValue;
  disabled: boolean;
  onChange: (value: DateFormValue) => void;
}) {
  const year = toInt(value.year);
  const month = toInt(value.month);
  const maxDay = year !== null && month !== null ? daysInMonth(year, month) : 31;
  return (
    <span className="grid gap-1">
      <DatePartsInput value={value} label="Ngày sinh" disabled={disabled} maxDay={maxDay} onChange={onChange} />
      {!disabled && <ErrorText error={formToDate(value, "Ngày sinh").error} />}
    </span>
  );
}

/**
 * Công tắc hai nấc Âm | Dương cho ngày mất, cao bằng các ô ngày bên cạnh. Nấc đang chọn có nền
 * trượt theo màu của lịch (vàng: âm, xanh: dương).
 */
function CalendarSwitch({
  value,
  disabled,
  onChange,
}: {
  value: DeathCalendar;
  disabled: boolean;
  onChange: (calendar: DeathCalendar) => void;
}) {
  const lunar = value === "LUNAR";
  const options = [
    { calendar: "LUNAR" as const, label: "Âm", Icon: Moon },
    { calendar: "SOLAR" as const, label: "Dương", Icon: Sun },
  ];
  return (
    <span
      role="radiogroup"
      aria-label="Lịch của ngày mất"
      className={`relative grid h-11 grid-cols-2 rounded-control border border-border-control bg-neutral-50 p-1 ${disabled ? "opacity-70" : ""}`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-md shadow-[0_1px_2px_rgba(24,51,46,0.18)] transition-[translate,background-color] duration-200 ${lunar ? "translate-x-0 bg-[#fff1d6]" : "translate-x-full bg-[#e3eef7]"}`}
      />
      {options.map(({ calendar, label, Icon }) => {
        const active = calendar === value;
        return (
          <button
            key={calendar}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            title={
              active
                ? `Đang nhập theo ${deathCalendarLabel[calendar].toLowerCase()}`
                : `Đổi sang ${deathCalendarLabel[calendar].toLowerCase()}`
            }
            onClick={(event) => {
              // Nằm trong <label> của trường: không để bấm nút lan sang ô nhập.
              event.preventDefault();
              if (!active) onChange(calendar);
            }}
            className={`relative z-1 inline-flex cursor-pointer items-center justify-center gap-1 rounded-md border-0 bg-transparent px-2.5 text-xs font-bold transition-colors disabled:cursor-default ${active ? (lunar ? "text-[#8a5a1c]" : "text-[#2f5d7c]") : "text-ink-subtle hover:not-disabled:text-ink"}`}
          >
            <Icon size={14} />
            {label}
          </button>
        );
      })}
    </span>
  );
}

/**
 * Ngày mất theo chế độ Âm lịch (mặc định) hoặc Dương lịch: chỉ hiện ô của lịch đang chọn. Đổi
 * chế độ khi đã có đủ ngày thì đổi ngày sang lịch kia. Ngày giỗ tính từ ngày mất, không nhập riêng.
 */
function DeathDateInput({
  value,
  disabled,
  onChange,
}: {
  value: DeathFormValue;
  disabled: boolean;
  onChange: (value: DeathFormValue) => void;
}) {
  const year = toInt(value.year);
  const month = toInt(value.month);
  const lunar = value.calendar === "LUNAR";
  const maxDay = lunar
    ? LUNAR_MONTH_MAX_DAYS
    : year !== null && month !== null
      ? daysInMonth(year, month)
      : 31;
  // Chỉ hiện ô "tháng nhuận" khi năm âm lịch đó có tháng nhuận đúng là tháng đang chọn.
  const leapAvailable =
    lunar && year !== null && month !== null && lunarToSolar({ day: 1, month, year, leap: true }) !== null;
  const parsed = formToDeathDate(value);
  const switchCalendar = (calendar: DeathCalendar) => {
    if (calendar === value.calendar) return;
    if (parsed.date) onChange(deathToForm(convertDeathDate(parsed.date, calendar)));
    else onChange({ ...value, calendar, leap: false });
  };
  const anniversary = lunarAnniversaryOf({ deathDate: parsed.date });
  const other =
    parsed.date && parsed.date.date.day !== null
      ? lunar
        ? `Dương lịch: ${formatPartialDate(deathDateSolar(parsed.date))}`
        : `Âm lịch: ${formatDeathDate(convertDeathDate(parsed.date, "LUNAR"))?.replace(" âm lịch", "")}`
      : null;
  return (
    <span className="grid gap-1.5">
      <DatePartsInput
        value={value}
        label="Ngày mất"
        disabled={disabled}
        maxDay={maxDay}
        onChange={(parts) =>
          onChange({ ...value, ...parts, leap: parts.month === value.month ? value.leap : false })
        }
        leading={
          <CalendarSwitch value={value.calendar} disabled={disabled} onChange={switchCalendar} />
        }
      />
      {leapAvailable && (
        <label className="inline-flex w-fit items-center gap-2 text-sm font-normal">
          <input
            type="checkbox"
            disabled={disabled}
            checked={value.leap}
            onChange={(event) => onChange({ ...value, leap: event.target.checked })}
          />
          Tháng {month} nhuận
        </label>
      )}
      {!disabled && <ErrorText error={parsed.error} />}
      {!parsed.error && (anniversary || other) && (
        <span className="text-xs text-ink-muted">
          {[
            other,
            anniversary &&
              `Ngày giỗ: ${formatLunar(anniversary.day, anniversary.month, false)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
    </span>
  );
}

/**
 * Địa chỉ là vị trí ghim trên bản đồ, như vị trí dòng họ ở trang Tổng quan; không có ô nhập địa
 * chỉ riêng. Chữ địa chỉ (`value`) tự lấy theo ghim (tên gợi ý đã chọn hoặc tra ngược tọa độ) để
 * hiện và tìm kiếm. Khi sửa: ô tìm và bản đồ để ghim. Khi xem: địa chỉ, bản đồ và liên kết Google
 * Maps; chưa ghim thì hiện ô trống báo chưa ghim.
 */
function AddressInput({
  value,
  location,
  disabled,
  onChange,
  onLocationChange,
  onAddressSuggest,
}: {
  value: string;
  location: GeoPoint | null;
  disabled: boolean;
  onChange: (value: string) => void;
  onLocationChange: (location: GeoPoint | null) => void;
  onAddressSuggest: (address: string) => void;
}) {
  const address = value.trim();
  return (
    <span className="grid gap-2 font-normal">
      {disabled ? (
        location ? (
          <span className="grid gap-1.5">
            {address && (
              <span className="flex items-start gap-1.5 text-sm text-ink">
                <MapPin size={15} className="mt-0.5 shrink-0 text-accent-deep" />
                {address}
              </span>
            )}
            <LocationMap
              key={`${location.latitude},${location.longitude}`}
              point={location}
              className="h-44"
              label="Bản đồ vị trí địa chỉ"
            />
            <MapLink point={location} directions />
          </span>
        ) : (
          <span className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border-default px-4 py-7 text-center">
            <MapPin size={24} className="text-neutral-600" />
            {/* Hồ sơ cũ có thể còn địa chỉ dạng chữ chưa ghim: vẫn hiện để không mất thông tin. */}
            {address && <span className="text-sm text-ink">{address}</span>}
            <span className="text-sm text-ink-subtle">Chưa ghim vị trí trên bản đồ.</span>
            {address && (
              <a
                href={googleMapsSearchUrl(value)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-fit items-center gap-1 text-sm text-accent-deep no-underline hover:underline"
              >
                <MapPinned size={13} /> Tìm địa chỉ trên bản đồ
              </a>
            )}
          </span>
        )
      ) : (
        <LocationPicker
          value={location}
          onChange={(next) => {
            onLocationChange(next);
            // Địa chỉ chỉ là chữ của ghim: bỏ ghim thì bỏ luôn địa chỉ.
            if (!next) onChange("");
          }}
          initialQuery={value}
          onAddressSuggest={onAddressSuggest}
          mapClassName="h-48"
          mapLabel="Bản đồ vị trí địa chỉ"
          placeholder="Gõ để tìm địa chỉ trên bản đồ"
        />
      )}
    </span>
  );
}

const genderOptions: Array<{ value: Gender | ""; label: string; icon: typeof Mars }> = [
  { value: "", label: "Chọn giới tính", icon: CircleHelp },
  { value: "MALE", label: "Nam", icon: Mars },
  { value: "FEMALE", label: "Nữ", icon: Venus },
  { value: "OTHER", label: "Khác", icon: CircleDot },
];

/**
 * Các nhóm của form hồ sơ, mỗi nhóm một thẻ. `privateFields` null thì không hiện nút
 * Công khai/Riêng tư (người xem không sửa được hồ sơ). `confirm` dùng để hỏi trước khi chuyển
 * về Còn sống (xóa thông tin về mất).
 */
export function ProfileSections({
  form,
  setForm,
  editing,
  privateFields,
  onTogglePrivacy,
  confirm,
  lockedEmail = false,
  only,
  narrow = false,
  stretch = false,
  assistPerson,
  biographyAi,
}: {
  form: ProfileFormState;
  setForm: Dispatch<SetStateAction<ProfileFormState>>;
  editing: boolean;
  privateFields: PersonPrivacyField[] | null;
  onTogglePrivacy: (key: PersonPrivacyField) => void;
  confirm: Confirm;
  /** Hồ sơ của tài khoản: email là email đăng ký tài khoản, không sửa được. */
  lockedEmail?: boolean;
  /** Chỉ hiện các nhóm này (mặc định: tất cả). */
  only?: SectionId[];
  /** Một cột (đặt trong cột hẹp bên trái). */
  narrow?: boolean;
  /** Thẻ tiểu sử, ghi chú giãn hết chiều cao còn lại (cột phải đặt trong flex dọc). */
  stretch?: boolean;
  /** Hồ sơ thành viên đã lưu: AI soạn tiểu sử dùng thêm dữ liệu gia phả của người này. */
  assistPerson?: { treeId: string; personId: string };
  /**
   * Tiểu sử đang lưu có phần do AI viết, chưa ai xác nhận (LMS-015): hiện nhãn "AI tạo".
   * `onConfirm` có khi người xem sửa được hồ sơ: bấm để xác nhận đã kiểm tra và bỏ nhãn.
   */
  biographyAi?: { onConfirm?: () => void; confirming?: boolean };
}) {
  const disabled = !editing;
  const setText = (key: TextKey) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const setStatus = async (deceased: boolean) => {
    if (
      !deceased &&
      form.isDeceased &&
      hasDeathInfo(form) &&
      !(await confirm(
        "Chuyển về Còn sống?",
        "Ngày mất, nơi mất và nơi an táng sẽ bị xóa khi bạn lưu.",
      ))
    )
      return;
    setForm((current) =>
      deceased
        ? { ...current, isDeceased: true }
        : {
            ...current,
            isDeceased: false,
            deathDate: emptyDeath(),
            deathPlace: "",
            burialPlace: "",
            // Thông tin về mất không còn, bỏ luôn cài đặt Riêng tư của chúng.
            privateFields: current.privateFields.filter(
              (key) => !DEATH_PRIVACY_FIELDS.includes(key),
            ),
          },
    );
  };

  const input = (field: Field): ReactNode => {
    switch (field.kind) {
      case "text":
      case "email": {
        const locked = field.kind === "email" && lockedEmail;
        return (
          <input
            type={field.kind === "email" ? "email" : "text"}
            className={formInputClass}
            disabled={disabled || locked}
            readOnly={locked}
            title={locked ? "Email đăng ký tài khoản" : undefined}
            value={form[field.key]}
            onChange={(event) => setText(field.key)(event.target.value)}
          />
        );
      }
      case "textarea":
        return (
          <textarea
            rows={field.key === "biography" ? 5 : 3}
            className={`${formTextareaClass} ${stretch ? "min-h-0 flex-1 resize-none" : ""}`}
            disabled={disabled}
            value={form[field.key]}
            onChange={(event) => setText(field.key)(event.target.value)}
          />
        );
      case "gender":
        return (
          <Select
            label={field.label}
            disabled={disabled}
            value={form.gender}
            onChange={(gender) => setForm((current) => ({ ...current, gender }))}
            options={form.gender ? genderOptions.slice(1) : genderOptions}
          />
        );
      case "status":
        return (
          <Select
            label={field.label}
            disabled={disabled}
            value={String(form.isDeceased)}
            onChange={(next) => void setStatus(next === "true")}
            options={[
              { value: "false", label: "Còn sống", icon: HeartPulse },
              { value: "true", label: "Đã mất", icon: Flower2 },
            ]}
          />
        );
      case "birthDate":
        return (
          <BirthDateInput
            value={form.birthDate}
            disabled={disabled}
            onChange={(birthDate) => setForm((current) => ({ ...current, birthDate }))}
          />
        );
      case "address":
        return (
          <AddressInput
            value={form.address}
            location={form.addressLocation}
            disabled={disabled}
            onChange={setText("address")}
            onLocationChange={(addressLocation) =>
              setForm((current) => ({ ...current, addressLocation }))
            }
            onAddressSuggest={(address) =>
              // Địa chỉ luôn theo ghim trên bản đồ; vẫn sửa tay được trước khi lưu.
              setForm((current) => ({ ...current, address: address.slice(0, 500) }))
            }
          />
        );
      case "deathDate":
        return (
          <DeathDateInput
            value={form.deathDate}
            disabled={disabled}
            onChange={(deathDate) => setForm((current) => ({ ...current, deathDate }))}
          />
        );
    }
  };

  return (
    <>
      {profileSections
        .filter((section) => section.id !== "death" || form.isDeceased)
        .filter((section) => !only || only.includes(section.id))
        .map((section) => {
          // Thẻ tiểu sử, ghi chú giãn theo chiều cao còn lại để hai cột dài bằng nhau.
          const grow = stretch && section.id === "story";
          return (
          <section
            key={section.id}
            className={`${surfaceCardClass} p-5 ${grow ? "flex flex-1 flex-col" : ""}`}
          >
            <CardHeader
              Icon={sectionIcon[section.id]}
              title={section.title}
            />
            <div
              className={
                grow
                  ? "flex flex-1 flex-col gap-4"
                  : `grid gap-4 ${narrow ? "" : "md:grid-cols-2"}`
              }
            >
              {section.fields.map((field) => {
                const privacyKey = PRIVACY_OF[field.key];
                // Ô có nhiều phần (ngày, liên kết) không bọc trong <label> để bấm vào tên trường
                // không nhảy nhầm vào một ô con hoặc nút.
                const Wrapper =
                  field.kind === "birthDate" ||
                  field.kind === "deathDate" ||
                  field.kind === "address"
                    ? "div"
                    : "label";
                return (
                  <Wrapper
                    key={field.key}
                    className={
                      grow
                        ? `flex min-h-28 flex-col gap-1.5 text-sm font-bold text-ink-label ${field.key === "biography" ? "flex-[3]" : "flex-[2]"}`
                        : `${formLabelClass} ${field.span && !narrow ? "md:col-span-2" : ""}`
                    }
                  >
                    {/* Ô nhập đứng trước trong DOM để bấm vào tên trường thì vào ô nhập, không bấm nhầm nút Công khai/Riêng tư. */}
                    {input(field)}
                    <span className="order-first flex items-center justify-between gap-2">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {field.label}
                        {REQUIRED.has(field.key) && <RequiredMark />}
                        {field.key === "biography" &&
                          (form.biographyAiGenerated ?? Boolean(biographyAi)) && (
                            <AiGeneratedBadge
                              onConfirm={editing ? undefined : biographyAi?.onConfirm}
                              confirming={biographyAi?.confirming}
                            />
                          )}
                      </span>
                      <span className="flex items-center gap-2">
                        {editing && (field.key === "biography" || field.key === "notes") && (
                          <AiAssistButton
                            field={field.key}
                            value={form[field.key]}
                            onApply={(value, meta) =>
                              setForm((current) => ({
                                ...current,
                                [field.key]: value,
                                // Tiểu sử của thành viên do AI viết (trừ sửa chính tả): gắn nhãn "AI tạo".
                                ...(field.key === "biography" && assistPerson && meta.action !== "proofread"
                                  ? { biographyAiGenerated: true }
                                  : {}),
                              }))
                            }
                            context={personContext(form)}
                            {...(field.key === "biography" && assistPerson ? { person: assistPerson } : {})}
                          />
                        )}
                        {privacyKey && privateFields && (
                          <PrivacyToggle
                            privacyKey={privacyKey}
                            privateFields={privateFields}
                            editing={editing}
                            onToggle={onTogglePrivacy}
                          />
                        )}
                      </span>
                    </span>
                  </Wrapper>
                );
              })}
            </div>
          </section>
          );
        })}
    </>
  );
}

/**
 * Nhãn "AI tạo" cạnh tiêu đề Tiểu sử (LMS-015). Có `onConfirm` thì kèm nút xác nhận đã kiểm tra.
 * Nằm trong <label> của ô: bấm nút không được lan sang ô nhập.
 */
function AiGeneratedBadge({
  onConfirm,
  confirming = false,
}: {
  onConfirm?: () => void;
  confirming?: boolean;
}) {
  return (
    <>
      <span
        className="inline-flex items-center gap-1 rounded-full border border-[#e2c58f] bg-[#fdf6e8] px-2 py-0.5 text-xs font-semibold text-[#7a5016]"
        title="Tiểu sử có phần do AI viết, chưa được xác nhận đã kiểm tra"
      >
        <Sparkles size={12} /> AI tạo
      </span>
      {onConfirm && (
        <button
          type="button"
          disabled={confirming}
          onClick={(event) => {
            event.preventDefault();
            onConfirm();
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border-control bg-surface px-2 py-0.5 text-xs font-semibold text-ink-soft hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {confirming ? <LoaderCircle size={12} className="animate-spin" /> : <Check size={12} />}
          Xác nhận đã kiểm tra
        </button>
      )}
    </>
  );
}
