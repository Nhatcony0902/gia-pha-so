import type { ConfirmLabels } from "../../app/providers/NotificationProvider";
import { ApiError } from "../../lib/api/client";

export class RuleWarningsDeclined extends Error {
  constructor() {
    super("Đã quay lại sửa");
  }
}

type Confirm = (title: string, message: string, labels?: ConfirmLabels) => Promise<boolean>;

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

export function ruleErrorText(error: unknown) {
  if (error instanceof ApiError && error.code === "RULE_VIOLATION" && error.violations.length)
    return error.violations.map((violation) => `• ${violation.message}`).join("\n");
  return error instanceof Error ? error.message : "Dữ liệu chưa hợp lệ";
}
