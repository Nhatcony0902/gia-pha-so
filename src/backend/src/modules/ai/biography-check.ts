import type { BiographyDraftWarning } from "@family-tree/shared-types";
import { normalizeText } from "./family-graph.js";

/**
 * Chống bịa cho bản nháp tiểu sử (LMS-015): mọi năm và tên riêng (cụm từ viết hoa) trong bản
 * viết phải có trong dữ liệu đã gửi cho AI (dữ liệu gia phả, thông tin trên trang, nội dung
 * hiện có, yêu cầu thêm). Không có thì trả cảnh báo để người dùng kiểm tra trước khi lưu.
 * Chỉ là lưới an toàn: không bắt được câu bịa không chứa năm hay tên riêng.
 */

/** Chữ hoa đầu câu hay đứng trước tên riêng; không coi là một phần của tên. */
const LEADING_WORDS = new Set(
  [
    "ông", "bà", "cụ", "cố", "kỵ", "anh", "chị", "em", "cô", "chú", "bác", "cậu", "dì",
    "thím", "mợ", "con", "cháu", "vợ", "chồng", "người", "sinh", "mất", "năm", "ngày",
    "tháng", "tại", "quê", "sau", "khi", "trong", "theo", "từ", "đến", "là", "và", "cùng",
    "với", "của", "hưởng", "mộ", "táng", "đời", "thứ", "hiển", "khảo", "tỷ", "tổ", "thủy",
    "tên", "húy", "tự", "hiệu", "dòng", "họ", "các", "những", "hai", "bốn",
  ].map(normalizeText),
);

const NAME_PATTERN = /\p{Lu}[\p{Ll}\p{M}]*(?:[ \t]+\p{Lu}[\p{Ll}\p{M}]*)+/gu;
const YEAR_PATTERN = /(?<!\d)(1[0-9]{3}|20[0-9]{2})(?!\d)/g;

export function checkDraft(draft: string, sources: ReadonlyArray<string | null | undefined>) {
  const source = sources.filter(Boolean).join("\n");
  const normalizedSource = normalizeText(source);
  const warnings: BiographyDraftWarning[] = [];
  const seen = new Set<string>();
  const add = (kind: BiographyDraftWarning["kind"], text: string) => {
    const key = `${kind}:${normalizeText(text)}`;
    if (seen.has(key)) return;
    seen.add(key);
    warnings.push({ kind, text });
  };

  for (const [, year] of draft.matchAll(YEAR_PATTERN))
    if (!source.includes(year!)) add("YEAR", year!);

  for (const [match] of draft.matchAll(NAME_PATTERN)) {
    const words = match.split(/\s+/);
    while (words.length && LEADING_WORDS.has(normalizeText(words[0]!))) words.shift();
    if (words.length < 2) continue;
    const name = words.join(" ");
    if (!normalizedSource.includes(normalizeText(name))) add("NAME", name);
  }
  return warnings;
}
