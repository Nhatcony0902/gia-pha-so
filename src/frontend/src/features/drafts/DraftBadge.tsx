import type { DraftMark, PersonSidebarDetail } from "@family-tree/shared-types";
import { AlertTriangle } from "lucide-react";
import { fieldLabel, formatChangeValue } from "../history/describe";
import { draftDetailOf, markLabel, markTone } from "./marks";

/** Nhãn nhỏ "Mới" / "Đã sửa" / "Sẽ xóa" của bản nháp. */
export function DraftBadge({ mark, className = "" }: { mark: DraftMark; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-px text-[11px] font-bold whitespace-nowrap ${markTone[mark].badge} ${className}`}
    >
      {markLabel[mark]}
    </span>
  );
}

/** Dấu thay đổi bị xung đột (người khác đã sửa) hoặc không còn ghi được. */
export function ProblemBadge({ problem }: { problem: "CONFLICT" | "STALE" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-bold ${problem === "STALE" ? "bg-[#a33d32] text-white" : "bg-[#d08a1a] text-white"}`}
      title={problem === "STALE" ? "Thay đổi này không còn ghi được" : "Người khác đã sửa cùng chỗ này"}
    >
      <AlertTriangle size={11} aria-hidden="true" />
      {problem === "STALE" ? "Lỗi" : "Xung đột"}
    </span>
  );
}

/**
 * Ở chế độ bản nháp: nhãn của hồ sơ và các trường đã sửa (giá trị gốc → đề xuất).
 * Hồ sơ của cây thật thì không hiện gì.
 */
export function DraftChangeNote({ person }: { person: PersonSidebarDetail }) {
  const detail = draftDetailOf(person);
  const change = detail?.draftChange;
  if (!change) return null;
  return (
    <div className="grid w-full justify-items-center gap-1.5">
      <DraftBadge mark={change.mark} />
      {change.mark === "MODIFIED" && change.fields.length > 0 && (
        <ul className="m-0 grid w-full gap-0.5 rounded-lg border border-[#ecc98a] bg-[#fffaf0] p-2 text-left text-xs text-ink-muted">
          {change.fields.map((field) => (
            <li key={field} className="list-none">
              <span className="font-semibold text-ink-soft">{fieldLabel(field)}: </span>
              <span className="line-through decoration-[#c9a49d]">
                {formatChangeValue(field, change.original[field])}
              </span>
              {" → "}
              <span className="text-ink">
                {formatChangeValue(field, (person as unknown as Record<string, unknown>)[field])}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
