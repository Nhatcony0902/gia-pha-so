import type {
  HideablePersonField,
  PersonProfileFields,
  PersonUpdateInput,
} from "@family-tree/shared-types";
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CircleDot,
  CircleHelp,
  Eye,
  EyeOff,
  Flower2,
  HeartPulse,
  Mars,
  Venus,
} from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { Select } from "../../components/ui/Select";
import {
  fieldVisibilityKey,
  hideableFieldLabel,
  SENSITIVE_FIELDS,
} from "../sharing/person-fields";
import {
  formInputClass,
  formLabelClass,
  formTextareaClass,
  surfaceCardClass,
} from "../../lib/ui-classes";

/**
 * Form hồ sơ người, dùng chung cho trang thành viên trong gia phả và trang cá nhân của tài khoản.
 * Trạng thái form là một bản ghi phẳng; `toForm` và `toPayload` đổi qua lại với dữ liệu API.
 */

export type ProfileFormState = Record<string, unknown>;

export type Field = {
  key: keyof PersonUpdateInput;
  label: string;
  type?:
    | "date"
    | "textarea"
    | "gender"
    | "precision"
    | "boolean"
    | "aliases"
    | "json"
    | "number"
    | "leap";
  span?: boolean;
  min?: number;
  max?: number;
  hint?: string;
};

export const profileSections: Array<{ title: string; fields: Field[] }> = [
  {
    title: "Thông tin định danh",
    fields: [
      { key: "fullName", label: "Họ và tên" },
      { key: "preferredName", label: "Tên thường gọi" },
      { key: "title", label: "Danh xưng / học hàm" },
      { key: "maidenName", label: "Tên trước hôn nhân" },
      {
        key: "aliases",
        label: "Tên khác (phân cách bằng dấu phẩy)",
        type: "aliases",
        span: true,
      },
      { key: "gender", label: "Giới tính", type: "gender" },
      { key: "identificationCode", label: "Mã định danh" },
      { key: "bloodType", label: "Nhóm máu" },
    ],
  },
  {
    title: "Sinh – mất",
    fields: [
      { key: "birthDate", label: "Ngày sinh", type: "date" },
      {
        key: "birthDatePrecision",
        label: "Độ chính xác ngày sinh",
        type: "precision",
      },
      { key: "birthPlace", label: "Nơi sinh" },
      { key: "isDeceased", label: "Đã mất", type: "boolean" },
      { key: "deathDate", label: "Ngày mất", type: "date" },
      {
        key: "deathDatePrecision",
        label: "Độ chính xác ngày mất",
        type: "precision",
      },
      { key: "deathPlace", label: "Nơi mất" },
      { key: "burialPlace", label: "Nơi an táng" },
      {
        key: "deathLunarDay",
        label: "Ngày giỗ âm lịch – ngày",
        type: "number",
        min: 1,
        max: 30,
        hint: "Để trống thì tự tính từ ngày mất",
      },
      {
        key: "deathLunarMonth",
        label: "Ngày giỗ âm lịch – tháng",
        type: "number",
        min: 1,
        max: 12,
      },
      { key: "deathLunarLeap", label: "Mất vào tháng nhuận", type: "leap" },
    ],
  },
  {
    title: "Quê quán và nơi cư trú",
    fields: [
      { key: "hometown", label: "Quê quán" },
      { key: "currentResidence", label: "Nơi ở hiện tại" },
      { key: "address", label: "Địa chỉ", span: true },
      { key: "nationality", label: "Quốc tịch" },
      { key: "ethnicity", label: "Dân tộc" },
      { key: "religion", label: "Tôn giáo" },
    ],
  },
  {
    title: "Học tập và công việc",
    fields: [
      { key: "occupation", label: "Nghề nghiệp" },
      { key: "employer", label: "Nơi công tác" },
      { key: "education", label: "Học vấn", type: "textarea", span: true },
    ],
  },
  {
    title: "Liên hệ",
    fields: [
      { key: "phone", label: "Số điện thoại" },
      { key: "email", label: "Email" },
      {
        key: "socialLinks",
        label: "Liên kết mạng xã hội (JSON)",
        type: "json",
        span: true,
      },
    ],
  },
  {
    title: "Tiểu sử và ghi chú",
    fields: [
      { key: "biography", label: "Tiểu sử", type: "textarea", span: true },
      { key: "notes", label: "Ghi chú", type: "textarea", span: true },
    ],
  },
];

export const toProfileForm = (
  person: PersonProfileFields & { hiddenFields?: HideablePersonField[] | null },
): ProfileFormState => ({
  ...person,
  birthDate: person.birthDate?.slice(0, 10) ?? "",
  deathDate: person.deathDate?.slice(0, 10) ?? "",
  aliases: person.aliases.join(", "),
  socialLinks: person.socialLinks
    ? JSON.stringify(person.socialLinks, null, 2)
    : "",
});

export const emptyProfileForm: ProfileFormState = {
  fullName: "",
  gender: "UNKNOWN",
  isDeceased: false,
  deathLunarLeap: false,
  aliases: "",
  socialLinks: "",
  hiddenFields: [...SENSITIVE_FIELDS],
};

export const toProfilePayload = (form: ProfileFormState): PersonUpdateInput => {
  let socialLinks: Record<string, string> | null = null;
  if (String(form.socialLinks ?? "").trim())
    socialLinks = JSON.parse(String(form.socialLinks));
  const payload: PersonUpdateInput = {};
  for (const section of profileSections)
    for (const field of section.fields) {
      const value = form[field.key];
      if (field.type === "aliases")
        payload.aliases = String(value ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      else if (field.type === "json") payload.socialLinks = socialLinks;
      else if (field.type === "number")
        (payload as Record<string, unknown>)[field.key] =
          value === "" || value === null || value === undefined
            ? null
            : Number(value);
      else if (field.type === "leap") payload.deathLunarLeap = Boolean(value);
      else if (field.type === "date")
        (payload as Record<string, unknown>)[field.key] = value
          ? new Date(`${value}T00:00:00.000Z`).toISOString()
          : null;
      else
        (payload as Record<string, unknown>)[field.key] =
          value === "" ? null : value;
    }
  payload.avatarUrl = (form.avatarUrl as string) || null;
  payload.avatarPublicId = (form.avatarPublicId as string) || null;
  if (Array.isArray(form.hiddenFields))
    payload.hiddenFields = form.hiddenFields as HideablePersonField[];
  return payload;
};

/**
 * Ẩn/hiện một trường. Hiện trường nhạy cảm thì hỏi lại trước.
 * `publicNote`: có gia phả đang công khai, người chưa đăng nhập cũng sẽ thấy.
 */
export async function toggleHiddenField(
  key: HideablePersonField,
  form: ProfileFormState,
  setForm: Dispatch<SetStateAction<ProfileFormState>>,
  confirm: (title: string, message: string) => Promise<boolean>,
  publicNote: boolean,
) {
  const current = Array.isArray(form.hiddenFields)
    ? (form.hiddenFields as HideablePersonField[])
    : [];
  const hidden = current.includes(key);
  if (hidden && SENSITIVE_FIELDS.includes(key)) {
    const accepted = await confirm(
      `Hiện ${hideableFieldLabel[key].toLowerCase()}?`,
      `Thông tin này sẽ hiển thị cho mọi thành viên của gia phả${
        publicNote
          ? ". Gia phả đang công khai nên người chưa đăng nhập cũng sẽ thấy"
          : ""
      }.`,
    );
    if (!accepted) return;
  }
  setForm((value) => ({
    ...value,
    hiddenFields: hidden
      ? current.filter((item) => item !== key)
      : [...current, key],
  }));
}

/** Tên trường kèm nút ẩn/hiện cho người sửa được hồ sơ. */
export function FieldLabel({
  field,
  hiddenFields,
  editing,
  onToggle,
}: {
  field: Field;
  hiddenFields: HideablePersonField[] | null;
  editing: boolean;
  onToggle: (key: HideablePersonField) => void;
}) {
  const key = fieldVisibilityKey[field.key];
  const hidden = Boolean(key && hiddenFields?.includes(key));
  return (
    <span className="order-first flex items-center justify-between gap-2">
      <span>
        {field.label}
        {field.key === "fullName" && " *"}
      </span>
      {key && hiddenFields && (
        <button
          type="button"
          disabled={!editing}
          onClick={(event) => {
            event.preventDefault();
            onToggle(key);
          }}
          title={
            hidden
              ? "Đang ẩn: chỉ người sửa được hồ sơ thấy. Bấm để hiện."
              : "Đang hiện cho mọi thành viên. Bấm để ẩn."
          }
          className={`inline-flex cursor-pointer items-center gap-1 rounded-full border-0 px-2 py-0.5 text-xs font-semibold disabled:cursor-default ${hidden ? "bg-[#fff1df] text-[#8a5a1c]" : "bg-[#e6efe9] text-accent-deep"}`}
        >
          {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
          {hidden ? "Ẩn" : "Hiện"}
        </button>
      )}
    </span>
  );
}

export function FieldInput({
  field,
  value,
  disabled,
  onChange,
}: {
  field: Field;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const common = formInputClass;
  if (field.type === "textarea" || field.type === "json")
    return (
      <textarea
        rows={field.type === "json" ? 4 : 3}
        className={formTextareaClass}
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  if (field.type === "gender")
    return (
      <Select
        label={field.label}
        disabled={disabled}
        value={String(value ?? "UNKNOWN")}
        onChange={onChange}
        options={[
          { value: "MALE", label: "Nam", icon: Mars },
          { value: "FEMALE", label: "Nữ", icon: Venus },
          { value: "OTHER", label: "Khác", icon: CircleDot },
          { value: "UNKNOWN", label: "Chưa rõ", icon: CircleHelp },
        ]}
      />
    );
  if (field.type === "precision")
    return (
      <Select
        label={field.label}
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(next) => onChange(next || null)}
        options={[
          { value: "", label: "Chưa xác định", icon: CircleHelp },
          { value: "DAY", label: "Chính xác đến ngày", icon: CalendarDays },
          { value: "MONTH", label: "Chính xác đến tháng", icon: CalendarRange },
          { value: "YEAR", label: "Chính xác đến năm", icon: Calendar },
        ]}
      />
    );
  if (field.type === "boolean" || field.type === "leap")
    return (
      <Select
        label={field.label}
        disabled={disabled}
        value={String(Boolean(value))}
        onChange={(next) => onChange(next === "true")}
        options={
          field.type === "leap"
            ? [
                { value: "false", label: "Không" },
                { value: "true", label: "Có, tháng nhuận" },
              ]
            : [
                { value: "false", label: "Còn sống", icon: HeartPulse },
                { value: "true", label: "Đã mất", icon: Flower2 },
              ]
        }
      />
    );
  if (field.type === "number")
    return (
      <input
        type="number"
        inputMode="numeric"
        min={field.min}
        max={field.max}
        placeholder={field.hint}
        className={common}
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  return (
    <input
      type={
        field.type === "date"
          ? "date"
          : field.key === "email"
            ? "email"
            : "text"
      }
      className={common}
      disabled={disabled}
      value={String(value ?? "")}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** Các mục của form hồ sơ, mỗi mục một thẻ. `hiddenFields` null thì không hiện nút ẩn/hiện. */
export function ProfileSections({
  form,
  setForm,
  editing,
  hiddenFields,
  onToggleHidden,
}: {
  form: ProfileFormState;
  setForm: Dispatch<SetStateAction<ProfileFormState>>;
  editing: boolean;
  hiddenFields: HideablePersonField[] | null;
  onToggleHidden: (key: HideablePersonField) => void;
}) {
  return (
    <>
      {profileSections.map((section) => (
        <section key={section.title} className={`${surfaceCardClass} p-5`}>
          <h2 className="mt-0 mb-4 font-display text-xl">{section.title}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {section.fields.map((field) => (
              <label
                key={field.key}
                className={`${formLabelClass} ${field.span ? "md:col-span-2" : ""}`}
              >
                {/* Ô nhập đứng trước trong DOM để bấm vào tên trường thì vào ô nhập, không bấm nhầm nút Ẩn/Hiện. */}
                <FieldInput
                  field={field}
                  value={form[field.key]}
                  disabled={!editing}
                  onChange={(value) =>
                    setForm((current) => ({
                      ...current,
                      [field.key]: value,
                    }))
                  }
                />
                <FieldLabel
                  field={field}
                  hiddenFields={hiddenFields}
                  editing={editing}
                  onToggle={onToggleHidden}
                />
              </label>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
