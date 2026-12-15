const dayFormat = new Intl.DateTimeFormat("vi-VN", { day: "2-digit" });
/** "Th 12": ngắn để vừa ô ngày (Intl cho "Tháng 12", quá dài). */
const monthLabel = (date: Date) => `Th ${date.getMonth() + 1}`;

/** Ô ngày kiểu tờ lịch: tháng nhỏ trên dải màu, ngày to bên dưới. */
export function DateBadge({ date, tone }: { date: Date; tone: string }) {
  return (
    <span
      className="grid w-11 shrink-0 justify-items-center overflow-hidden rounded-lg border bg-white leading-none"
      style={{ borderColor: `${tone}40` }}
    >
      <span
        className="w-full py-0.5 text-center text-[0.62rem] font-bold text-white"
        style={{ background: tone }}
      >
        {monthLabel(date)}
      </span>
      <span className="py-1 font-display text-base font-semibold text-ink">
        {dayFormat.format(date)}
      </span>
    </span>
  );
}
