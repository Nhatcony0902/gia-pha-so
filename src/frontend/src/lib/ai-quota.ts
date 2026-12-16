const pad2 = (value: number) => String(value).padStart(2, "0");

export function formatResetTime(iso: string) {
  const date = new Date(iso);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())} ${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}`;
}

export function formatAiQuota(quota: {
  remainingToday: number;
  dailyQuestions: number;
  resetsAt?: string | null;
}) {
  const count = `Còn ${quota.remainingToday}/${quota.dailyQuestions} lượt hỏi.`;
  return quota.resetsAt ? `${count} Reset vào ${formatResetTime(quota.resetsAt)}` : count;
}
