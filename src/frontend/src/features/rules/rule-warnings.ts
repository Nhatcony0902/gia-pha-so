import type { ConfirmLabels } from "../../app/providers/NotificationProvider";
import { ApiError } from "../../lib/api/client";

/** Người dùng chọn "Quay lại sửa" ở hộp cảnh báo: không lưu, không cần báo lỗi. */
export class RuleWarningsDeclined extends Error {
  constructor() {
    super("Đã quay lại sửa");
  }
}

type Confirm = (title: string, message: string, labels?: ConfirmLabels) => Promise<boolean>;

/**
 * Gửi thao tác ghi; nếu máy chủ trả cảnh báo quy tắc (RULE_WARNINGS) thì hỏi người dùng
 * "Vẫn lưu" hay "Quay lại sửa". Chọn Vẫn lưu thì gửi lại với `acceptWarnings: true`.
 * Vi phạm mức Áp dụng (RULE_VIOLATION) không hỏi mà báo lỗi như bình thường.
 */
export async function withRuleWarnings<T>(
  confirm: Confirm,
  run: (acceptWarnings: boolean) => Promise<T>,
): Promise<T> {
  try {
    return await run(false);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "RULE_WARNINGS") throw error;
    const list = error.violations.map((violation) => `• ${violation.message}`).join("\n");
    const accepted = await confirm(
      "Dữ liệu có điểm bất thường",
      `${list}\n\nBạn kiểm tra lại, hoặc vẫn lưu nếu thông tin là đúng.`,
      { confirm: "Vẫn lưu", cancel: "Quay lại sửa" },
    );
    if (!accepted) throw new RuleWarningsDeclined();
    return run(true);
  }
}

/** Nội dung lỗi để hiện cho người dùng. Vi phạm quy tắc thì liệt kê từng dòng. */
export function ruleErrorText(error: unknown) {
  if (error instanceof ApiError && error.code === "RULE_VIOLATION" && error.violations.length)
    return error.violations.map((violation) => `• ${violation.message}`).join("\n");
  return error instanceof Error ? error.message : "Dữ liệu chưa hợp lệ";
}
