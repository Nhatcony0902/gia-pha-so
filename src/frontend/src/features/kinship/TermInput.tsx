import { KINSHIP_TERM_MAX_LENGTH, capitalize } from "@family-tree/shared-types/kinship";
import { useState, type InputHTMLAttributes } from "react";

const lowerFirst = (value: string) =>
  value ? value[0]!.toLocaleLowerCase("vi-VN") + value.slice(1) : value;

/**
 * Ô sửa một từ gọi. Ô luôn chứa từ đang dùng (từ đã đặt, không có thì từ mặc định) dưới dạng chữ thật,
 * người dùng tự xóa rồi gõ. Xóa trống hoặc gõ lại đúng từ mặc định nghĩa là dùng từ mặc định;
 * rời ô khi đang trống thì ô hiện lại từ mặc định.
 *
 * `capitalized`: ô hiện chữ đầu viết hoa (sơ đồ), khi lưu đưa chữ đầu về viết thường như từ chuẩn.
 */
export function TermInput({
  value,
  fallback,
  capitalized = false,
  onChange,
  onFocus,
  onBlur,
  ...props
}: {
  value: string | undefined;
  fallback: string;
  capitalized?: boolean;
  onChange: (value: string | null) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange">) {
  const show = (text: string) => (capitalized ? capitalize(text) : text);
  const current = show(value ?? fallback);
  // Đang gõ thì giữ đúng chữ trong ô (kể cả ô trống), không thay bằng từ mặc định.
  const [text, setText] = useState<string | null>(null);

  return (
    <input
      {...props}
      value={text ?? current}
      maxLength={KINSHIP_TERM_MAX_LENGTH}
      onFocus={(event) => {
        setText(current);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setText(null);
        onBlur?.(event);
      }}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const stored = capitalized ? lowerFirst(next) : next;
        onChange(stored.trim() === "" || stored === fallback ? null : stored);
      }}
    />
  );
}
