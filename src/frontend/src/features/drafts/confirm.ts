import type { ConfirmLabels } from "../../app/providers/NotificationProvider";
import { ApiError } from "../../lib/api/client";
import { RuleWarningsDeclined, withRuleWarnings } from "../rules/rule-warnings";

type Confirm = (title: string, message: string, labels?: ConfirmLabels) => Promise<boolean>;

/**
 * Ghi bản nháp (xuất bản hoặc duyệt): máy chủ báo trường bị người khác sửa (DRAFT_CONFLICTS)
 * thì hỏi có ghi đè không; báo cảnh báo quy tắc thì hỏi như các màn hình khác.
 */
export async function withDraftConfirmations<T>(
  confirm: Confirm,
  run: (options: { acceptWarnings: boolean; acceptConflicts: boolean }) => Promise<T>,
): Promise<T> {
  let acceptConflicts = false;
  for (;;) {
    try {
      return await withRuleWarnings(confirm, (acceptWarnings) => run({ acceptWarnings, acceptConflicts }));
    } catch (error) {
      if (acceptConflicts || !(error instanceof ApiError) || error.code !== "DRAFT_CONFLICTS") throw error;
      const accepted = await confirm(
        "Có trường đã được người khác sửa",
        `${error.message}. Các trường có dấu "Xung đột" trong danh sách thay đổi sẽ nhận giá trị của bản nháp.`,
        { confirm: "Vẫn ghi đè", cancel: "Quay lại xem" },
      );
      if (!accepted) throw new RuleWarningsDeclined();
      acceptConflicts = true;
    }
  }
}
