const pad2 = (value: number) => String(value).padStart(2, "0");

/** "07:00 03/12" theo giờ máy người dùng. */
export function formatResetTime(iso: string) {
  const date = new Date(iso);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())} ${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}`;
}

/**
 * Dòng hạn mức hỏi AI dùng chung cho AI viết giúp và Hỏi đáp AI:
 * "Còn 11/15 lượt hỏi. Reset vào 07:00 03/12". Máy chủ cũ chưa trả `resetsAt` thì bỏ vế sau.
 */
export function formatAiQuota(quota: {
  remainingToday: number;
  dailyQuestions: number;
  resetsAt?: string | null;
}) {
  const count = `Còn ${quota.remainingToday}/${quota.dailyQuestions} lượt hỏi.`;
  return quota.resetsAt ? `${count} Reset vào ${formatResetTime(quota.resetsAt)}` : count;
}
