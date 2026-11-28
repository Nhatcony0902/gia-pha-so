import type {
  BiographyDraftWarning,
  BiographyStyle,
} from "@family-tree/shared-types";
import type {
  GenerateContentParameters,
  GenerateContentResponse,
} from "@google/genai";
import { FamilyGraph, normalizeText } from "./family-graph.js";
import {
  GeminiTimeoutError,
  isDailyQuotaError,
  isTransientError,
  retryDelay,
  shortError,
  sleep,
  WEB_RETRY,
  withTimeout,
  type RetryPolicy,
} from "./retry.js";
import type { SnapshotPerson } from "./tree-snapshot.js";

/**
 * Bản nháp tiểu sử bằng AI (LMS-015).
 *
 * Model chỉ nhận một bộ dữ kiện dựng sẵn từ FamilyGraph (đã qua `snapshotForAi`, nên người còn
 * sống bị ẩn chi tiết theo cài đặt của gia phả). Không có tool, không có gì khác để tra cứu: mọi
 * thông tin trong bản nháp phải lấy từ bộ dữ kiện này. Sau khi sinh, `checkDraft` dò năm và tên
 * riêng không có trong dữ kiện để người dùng xem lại.
 */

export const BIOGRAPHY_MAX_LENGTH = 4_000;

const PRECISION_FORMAT = {
  DAY: (d: Date) =>
    `ngày ${d.getUTCDate()} tháng ${d.getUTCMonth() + 1} năm ${d.getUTCFullYear()}`,
  MONTH: (d: Date) => `tháng ${d.getUTCMonth() + 1} năm ${d.getUTCFullYear()}`,
  YEAR: (d: Date) => `năm ${d.getUTCFullYear()}`,
} as const;

/** "ngày 5 tháng 3 năm 1920" / "tháng 3 năm 1920" / "năm 1920", theo độ chính xác đã lưu. */
export function vietnameseDate(
  date: Date | null,
  precision: SnapshotPerson["birthDatePrecision"],
) {
  if (!date) return null;
  return PRECISION_FORMAT[precision ?? "DAY"](date);
}

const genderText = (gender: SnapshotPerson["gender"]) =>
  gender === "MALE" ? "nam" : gender === "FEMALE" ? "nữ" : "không rõ";

const compact = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) =>
        item !== null &&
        item !== undefined &&
        item !== "" &&
        !(Array.isArray(item) && item.length === 0),
    ),
  ) as Partial<T>;

const MARRIAGE_STATUS = {
  MARRIED: "vợ chồng",
  DIVORCED: "đã ly hôn",
  SEPARATED: "đã ly thân",
  WIDOWED: "góa",
} as const;

/** Dữ kiện về một người, đủ để viết tiểu sử. Chỉ chứa thông tin có trong gia phả. */
export function biographyFacts(graph: FamilyGraph, personId: string) {
  const person = graph.person(personId);
  const nameOf = (id: string) => graph.person(id).fullName;
  const parents = graph.parentsOf(person.id);
  const parentOf = (gender: SnapshotPerson["gender"]) =>
    parents.find((edge) => graph.person(edge.personId).gender === gender);
  const father = parentOf("MALE");
  const mother = parentOf("FEMALE");
  const birthOrder = parents.find((edge) => edge.birthOrder)?.birthOrder;
  const children = [
    ...new Map(
      graph.childrenOf(person.id).map((edge) => [edge.personId, edge] as const),
    ).values(),
  ]
    .map((edge) => {
      const child = graph.person(edge.personId);
      return {
        order: edge.birthOrder,
        born: child.birthDate?.getUTCFullYear() ?? null,
        entry: compact({
          name: child.fullName,
          gender: genderText(child.gender),
          birthOrder: edge.birthOrder,
          bornYear: child.birthDate?.getUTCFullYear() ?? null,
          adopted: edge.kind === "ADOPTIVE" ? true : null,
        }),
      };
    })
    .sort(
      (a, b) =>
        (a.order ?? 99) - (b.order ?? 99) ||
        (a.born ?? 9999) - (b.born ?? 9999),
    )
    .map((child) => child.entry);
  const spouses = graph
    .spousesOf(person.id)
    .slice()
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((edge) =>
      compact({
        name: nameOf(edge.personId),
        status: edge.status ? MARRIAGE_STATUS[edge.status] : null,
        order: edge.order,
      }),
    );
  const age = graph.age(person);

  return compact({
    fullName: person.fullName,
    otherNames: [
      ...(person.preferredName ? [person.preferredName] : []),
      ...person.aliases,
    ],
    gender: genderText(person.gender),
    generation: graph.generation(person.id),
    title: person.title,
    born: vietnameseDate(person.birthDate, person.birthDatePrecision),
    birthPlace: person.birthPlace,
    hometown: person.hometown,
    isDeceased: person.isDeceased,
    died: person.isDeceased
      ? (vietnameseDate(person.deathDate, person.deathDatePrecision) ??
        "đã mất, không rõ ngày")
      : null,
    deathPlace: person.isDeceased ? person.deathPlace : null,
    ageAtDeath: person.isDeceased ? age : null,
    age: person.isDeceased ? null : age,
    burialPlace: person.isDeceased ? person.burialPlace : null,
    occupation: person.occupation,
    education: person.education,
    currentResidence: person.isDeceased ? null : person.currentResidence,
    father: father
      ? compact({
          name: nameOf(father.personId),
          adoptive: father.kind === "ADOPTIVE" ? true : null,
        })
      : null,
    mother: mother
      ? compact({
          name: nameOf(mother.personId),
          adoptive: mother.kind === "ADOPTIVE" ? true : null,
        })
      : null,
    birthOrder,
    spouses,
    children,
    existingBiography: person.biography,
    detailsHidden: person.detailsHidden ? true : null,
  });
}

export type BiographyFacts = ReturnType<typeof biographyFacts>;

const COMMON_RULES = `
Luật bắt buộc:
- Chỉ dùng thông tin trong dữ kiện JSON được gửi kèm. Không thêm năm, ngày, địa danh, tên người, nghề nghiệp, chức vụ, sự kiện, tính cách hay lời khen nào không có trong đó. Thiếu thông tin thì bỏ qua, không đoán, không viết "có lẽ".
- Không suy diễn hoàn cảnh hay quan hệ: không tự viết ai nuôi ai, ở vậy, tái giá, con chung hay con riêng, hoàn cảnh khó khăn, công lao, tình cảm… nếu dữ kiện không nói. Mỗi người con chỉ ghi đúng "birthOrder" (con thứ mấy trong nhà) và "adopted" (con nuôi) như dữ kiện.
- Ngày tháng giữ đúng như dữ kiện (đều là dương lịch). Không tự đổi sang âm lịch, không tự tính ngày giỗ, không tự tính can chi.
- Ý nghĩa các trường: "birthOrder" là con thứ mấy trong nhà; "generation" là đời thứ mấy trong dòng họ; "hometown" là quê quán, KHÔNG phải nơi sinh (chỉ viết "sinh tại" khi có "birthPlace"); "currentResidence" là nơi đang ở; "adopted" là con nuôi, "adoptive" là cha nuôi/mẹ nuôi.
- Nếu có "existingBiography" thì giữ đủ các ý trong đó nhưng viết lại cho liền mạch: không chép nguyên câu, không lặp lại ý đã nói. Nghề nghiệp viết thường như trong câu văn.
- Nếu "detailsHidden" là true: người này còn sống và dòng họ không chia sẻ chi tiết với AI. Chỉ viết từ phần dữ kiện có, không nhắc tới việc bị ẩn.
- Viết tiếng Việt có dấu, văn bản thuần: không tiêu đề, không markdown, không gạch đầu dòng, không lời mở đầu kiểu "Dưới đây là".`;

export function biographySystemInstruction(style: BiographyStyle) {
  if (style === "PHA_KY")
    return `Bạn soạn mục phả ký cho một người trong cuốn gia phả của dòng họ, theo lối gia phả truyền thống Việt Nam.
Cách viết: một đoạn ngắn (3–6 câu), trang trọng, ngắn gọn, xưng "ông"/"bà"; chỉ gọi "cụ" khi người đã mất thọ từ 60 tuổi trở lên hoặc thuộc đời 1–2. Người mất khi còn trẻ thì nói "hưởng dương", người thọ thì nói "hưởng thọ". Theo thứ tự nếu có dữ kiện: họ tên và tên gọi khác (tên húy, tên tự, hiệu), đời thứ mấy, con thứ mấy của ai; năm sinh; quê quán (viết "quê ở…", không viết "sinh tại…" trừ khi có "birthPlace"); chức tước hay nghề nghiệp; ngày mất, hưởng thọ bao nhiêu tuổi, nơi an táng; vợ/chồng; các con theo thứ tự.
${COMMON_RULES}`;
  return `Bạn viết bản nháp tiểu sử cho một người trong gia phả, để con cháu đọc trên trang hồ sơ.
Cách viết: văn xuôi tự nhiên, ấm áp nhưng mộc mạc, 1–3 đoạn tùy lượng dữ kiện (ít dữ kiện thì viết ngắn). Gọi người này bằng họ tên hoặc "ông"/"bà" (chỉ gọi "cụ" với người đã mất ở tuổi cao); nói về gia đình (cha mẹ, vợ/chồng, các con) bằng tên.
${COMMON_RULES}`;
}

export function biographyPrompt(facts: BiographyFacts) {
  return `Dữ kiện (JSON):\n${JSON.stringify(facts, null, 2)}\n\nHãy viết.`;
}

/** Bỏ dấu markdown và lời mở đầu thừa, cắt về độ dài tối đa. */
export function cleanDraft(text: string) {
  return text
    .replace(/^```[a-z]*\s*|```\s*$/g, "")
    .replace(/\*\*|__|^#+\s*/gm, "")
    .replace(/^[ 	]*[-*•][ 	]+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, BIOGRAPHY_MAX_LENGTH);
}

/** Chữ hoa đầu câu hay đứng trước tên riêng; không coi là một phần của tên. */
const LEADING_WORDS = new Set(
  [
    "ông",
    "bà",
    "cụ",
    "cố",
    "kỵ",
    "anh",
    "chị",
    "em",
    "cô",
    "chú",
    "bác",
    "cậu",
    "dì",
    "thím",
    "mợ",
    "con",
    "cháu",
    "vợ",
    "chồng",
    "người",
    "sinh",
    "mất",
    "năm",
    "ngày",
    "tháng",
    "tại",
    "quê",
    "sau",
    "khi",
    "trong",
    "theo",
    "từ",
    "đến",
    "là",
    "và",
    "cùng",
    "với",
    "của",
    "hưởng",
    "mộ",
    "táng",
    "đời",
    "thứ",
    "hiển",
    "khảo",
    "tỷ",
    "tổ",
    "thủy",
    "tên",
    "húy",
    "tự",
    "hiệu",
    "dòng",
    "họ",
    "các",
    "những",
    "hai",
    "bốn",
  ].map(normalizeText),
);

const NAME_PATTERN = /\p{Lu}[\p{Ll}\p{M}]*(?:[ \t]+\p{Lu}[\p{Ll}\p{M}]*)+/gu;
const YEAR_PATTERN = /(?<!\d)(1[0-9]{3}|20[0-9]{2})(?!\d)/g;

/**
 * Chống bịa (LMS-015): mọi năm và tên riêng (cụm từ viết hoa) trong bản nháp phải có trong dữ
 * kiện. Không có thì trả cảnh báo để người dùng kiểm tra trước khi lưu. Chỉ là lưới an toàn: không
 * bắt được câu bịa không chứa năm hay tên riêng.
 */
export function checkDraft(
  draft: string,
  facts: BiographyFacts,
): BiographyDraftWarning[] {
  const source = JSON.stringify(facts);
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
    while (words.length && LEADING_WORDS.has(normalizeText(words[0]!)))
      words.shift();
    if (words.length < 2) continue;
    const name = words.join(" ");
    if (!normalizedSource.includes(normalizeText(name))) add("NAME", name);
  }
  return warnings;
}

/** Phần của client Gemini dùng để viết tiểu sử (gọi một lần, không stream). */
export type TextModel = {
  generateContent(
    params: GenerateContentParameters,
  ): Promise<GenerateContentResponse>;
};

/**
 * Gọi model một lần lấy bản nháp. Lỗi tạm thời thì thử lại, hết lượt hoặc hết quota ngày thì đổi
 * sang model dự phòng, giống luồng chat (LMS-016).
 */
export async function generateBiographyText(input: {
  model: TextModel;
  modelName: string;
  fallbackModelName?: string;
  style: BiographyStyle;
  facts: BiographyFacts;
  retry?: RetryPolicy;
  onRetry?: (message: string) => void;
}) {
  const retry = input.retry ?? WEB_RETRY;
  let activeModel = input.modelName;
  for (let attempt = 1; ; attempt++) {
    const controller = new AbortController();
    try {
      const response = await withTimeout(
        input.model.generateContent({
          model: activeModel,
          contents: [
            { role: "user", parts: [{ text: biographyPrompt(input.facts) }] },
          ],
          config: {
            systemInstruction: biographySystemInstruction(input.style),
            temperature: 0.2,
            maxOutputTokens: 2_048,
            abortSignal: controller.signal,
          },
        }),
        retry.timeoutMs,
        undefined,
        () => controller.abort(),
      );
      const text = cleanDraft(
        (response.candidates?.[0]?.content?.parts ?? [])
          .filter((part) => part.text && !part.thought)
          .map((part) => part.text)
          .join(""),
      );
      if (!text)
        throw Object.assign(new Error("Model trả về rỗng"), { status: 503 });
      return { text, model: activeModel };
    } catch (error) {
      if (!isTransientError(error)) throw error;
      // Quá hạn thì đổi model ngay: model đang treo thường treo tiếp, người dùng đang chờ.
      if (
        attempt >= retry.attempts ||
        isDailyQuotaError(error) ||
        error instanceof GeminiTimeoutError
      ) {
        const fallback = input.fallbackModelName;
        if (!fallback || activeModel === fallback) throw error;
        input.onRetry?.(
          `${activeModel} lỗi (${shortError(error)}), chuyển sang ${fallback}`,
        );
        activeModel = fallback;
        attempt = 0;
        continue;
      }
      const waitMs = retryDelay(retry, attempt);
      input.onRetry?.(
        `${activeModel} lỗi (${shortError(error)}), thử lại sau ${waitMs / 1000}s`,
      );
      await sleep(waitMs);
    }
  }
}
