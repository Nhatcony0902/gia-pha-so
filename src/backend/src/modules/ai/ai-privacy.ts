import type { SnapshotPerson, TreeSnapshot } from "./tree-snapshot.js";

/**
 * Riêng tư khi gửi dữ liệu gia phả sang dịch vụ AI (LMS-023, ADR-0008).
 *
 * - AI chỉ chạy khi trưởng họ (OWNER) đã bật, tức là đồng ý gửi dữ liệu sang Gemini.
 * - Mặc định chi tiết của người còn sống bị ẩn trước khi vào tool: chỉ giữ tên, giới tính,
 *   năm sinh, quê quán và quan hệ, đủ để trả lời câu hỏi quan hệ và thống kê.
 * - Hồ sơ của chính người đang hỏi không bị ẩn: họ tự hỏi về mình.
 *
 * Lớp này chồng lên quyền xem trường Riêng tư (access/person-privacy): ảnh chụp đã bỏ các trường
 * người hỏi không được xem, rồi mới ẩn thêm chi tiết người còn sống ở đây. Ẩn ngay trên ảnh chụp,
 * trước khi dựng FamilyGraph, nên mọi tool (kể cả search_content và embedding) chỉ thấy bản đã ẩn.
 */
export type AiTreeSettings = {
  aiEnabledAt: Date | null;
  aiShareLivingDetails: boolean;
};

/** Cột cần đọc từ FamilyTree để áp dụng cài đặt AI. */
export const AI_SETTINGS_SELECT = {
  aiEnabledAt: true,
  aiShareLivingDetails: true,
} as const;

/** Các trường bị ẩn với người còn sống. Ngày sinh được rút về năm. */
export const HIDDEN_LIVING_FIELDS = [
  "occupation",
  "biography",
  "birthPlace",
  "title",
  "phone",
  "email",
  "address",
  "notes",
] as const satisfies ReadonlyArray<keyof SnapshotPerson>;

export function isAiEnabled(settings: Pick<AiTreeSettings, "aiEnabledAt">) {
  // `!=`: thiếu cột (undefined) cũng coi là chưa bật.
  return settings.aiEnabledAt != null;
}

/** Lỗi trả về khi gia phả chưa bật AI (403, chưa gửi gì sang Gemini). */
export const AI_CONSENT_REQUIRED = {
  code: "AI_CONSENT_REQUIRED",
  message:
    "Trưởng họ chưa bật trợ lý AI cho gia phả này, nên dữ liệu chưa được gửi sang dịch vụ AI.",
} as const;

function hideLivingDetails(person: SnapshotPerson): SnapshotPerson {
  const hidden: SnapshotPerson = {
    ...person,
    birthDate: person.birthDate
      ? { year: person.birthDate.year, month: null, day: null }
      : null,
    occupation: null,
    biography: null,
    detailsHidden: true,
  };
  // Các trường tùy chọn: chỉ đặt null khi ảnh chụp có tải trường đó.
  for (const key of HIDDEN_LIVING_FIELDS)
    if (key in hidden) (hidden as Record<string, unknown>)[key] = null;
  return hidden;
}

/** Bản ảnh chụp được phép gửi sang AI theo cài đặt của gia phả. Không sửa ảnh chụp gốc. */
export function snapshotForAi<T extends TreeSnapshot>(
  snapshot: T,
  settings: Pick<AiTreeSettings, "aiShareLivingDetails">,
  mePersonId: string | null,
): T {
  if (settings.aiShareLivingDetails) return snapshot;
  return {
    ...snapshot,
    persons: snapshot.persons.map((person) =>
      person.isDeceased || person.id === mePersonId
        ? person
        : hideLivingDetails(person),
    ),
  };
}

/** Thêm vào system prompt khi có người bị ẩn chi tiết, để model không nói "gia phả chưa có". */
export const PRIVACY_RULES = `
Riêng tư với AI: người có "detailsHidden": true là người còn sống mà dòng họ chọn không chia sẻ chi tiết với AI. Với họ bạn chỉ biết tên, giới tính, năm sinh, quê quán và quan hệ. Ai hỏi nghề nghiệp, nơi ở, liên hệ, tiểu sử hay ngày sinh cụ thể của họ thì nói thông tin này được ẩn với trợ lý AI theo cài đặt riêng tư của dòng họ và mời xem trang hồ sơ, không nói là gia phả không có.`;
