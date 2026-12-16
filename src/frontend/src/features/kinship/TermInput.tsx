import { KINSHIP_TERM_MAX_LENGTH, capitalize } from "@family-tree/shared-types/kinship";
import { useState, type InputHTMLAttributes } from "react";

const lowerFirst = (value: string) =>
  value ? value[0]!.toLocaleLowerCase("vi-VN") + value.slice(1) : value;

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
