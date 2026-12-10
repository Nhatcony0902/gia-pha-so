import type { TreeChangeEntry, TreeChangeKind } from "@family-tree/shared-types";
import {
  ClipboardCheck,
  FileUp,
  GitFork,
  Link2,
  Lock,
  Pencil,
  Trash2,
  Unlink,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Avatar } from "../../components/ui/Avatar";
import { dayLabel } from "../../lib/date-range";
import {
  actorLineParts,
  changeTitleParts,
  fieldChanges,
  groupByBatch,
  type ChangeBatch,
  type FieldChangeLine,
} from "./describe";
import { PersonText, useTreePeople, type TreePeople } from "./PersonText";

const kindMeta: Record<TreeChangeKind, { icon: LucideIcon; tone: string }> = {
  PERSON_CREATED: { icon: UserPlus, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  PERSON_UPDATED: { icon: Pencil, tone: "bg-[#fff4e0] text-[#7a571e]" },
  PERSON_DELETED: { icon: Trash2, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  RELATIONSHIP_CREATED: { icon: GitFork, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  RELATIONSHIP_UPDATED: { icon: GitFork, tone: "bg-[#fff4e0] text-[#7a571e]" },
  RELATIONSHIP_DELETED: { icon: GitFork, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  ACCOUNT_LINKED: { icon: Link2, tone: "bg-[#eef1fb] text-[#3b4a8a]" },
  ACCOUNT_UNLINKED: { icon: Unlink, tone: "bg-neutral-100 text-ink-soft" },
};

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

/**
 * Danh sách lịch sử thay đổi: theo ngày, mỗi lần ghi (một lô) là một khối, trong khối là từng
 * thay đổi và giá trị trước/sau. Tên người còn trong gia phả dẫn tới hồ sơ của họ.
 */
export function ChangeList({ treeId, entries }: { treeId: string; entries: TreeChangeEntry[] }) {
  const people = useTreePeople(treeId);
  const days: Array<{ day: string; batches: Array<{ batch: ChangeBatch; index: number }> }> = [];
  groupByBatch(entries).forEach((batch, index) => {
    const day = dayLabel(new Date(batch.createdAt));
    const last = days.at(-1);
    if (last?.day === day) last.batches.push({ batch, index });
    else days.push({ day, batches: [{ batch, index }] });
  });
  return (
    <div className="grid gap-5">
      {days.map((group) => (
        <section key={group.day} className="grid gap-2">
          <h3 className="m-0 text-xs font-bold text-ink-subtle first-letter:uppercase">{group.day}</h3>
          {group.batches.map(({ batch, index }) => (
            // `data-post-index`: thứ tự khối, để thanh trượt ngày biết đang xem khối nào và nhảy tới.
            <div
              key={`${batch.batchId}-${batch.entries[0]!.id}`}
              data-post-index={index}
              className="min-w-0 scroll-mt-[calc(var(--app-header-h)+5rem)]"
            >
              <BatchCard treeId={treeId} batch={batch} people={people} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function BatchCard({
  treeId,
  batch,
  people,
}: {
  treeId: string;
  batch: ChangeBatch;
  people: TreePeople;
}) {
  const first = batch.entries[0]!;
  return (
    <article className="grid gap-3 rounded-xl border border-border-default bg-white p-3">
      {/* Ảnh đại diện cùng cỡ (size-8) và cùng cột với biểu tượng từng thay đổi bên dưới. */}
      <header className="flex items-center gap-3 text-[0.8rem] text-ink-muted">
        <Avatar name={first.actor.name} size="sm" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-ink-soft">
            <PersonText treeId={treeId} parts={actorLineParts(first)} people={people} />
          </span>
          {first.approvedBy && (
            <ClipboardCheck size={13} className="text-accent-deep" aria-label="Đã qua duyệt" />
          )}
          {first.source === "AI_IMPORT" && <FileUp size={13} aria-label="Nhập từ tài liệu" />}
          <span aria-hidden="true">·</span>
          <time dateTime={first.createdAt}>{timeOf(first.createdAt)}</time>
        </div>
      </header>
      {first.note && <p className="m-0 pl-11 text-sm text-ink-muted italic">“{first.note}”</p>}
      <ol className="m-0 grid list-none gap-2.5 p-0">
        {batch.entries.map((entry) => (
          <ChangeRow key={entry.id} treeId={treeId} entry={entry} people={people} />
        ))}
      </ol>
    </article>
  );
}

function ChangeRow({
  treeId,
  entry,
  people,
}: {
  treeId: string;
  entry: TreeChangeEntry;
  people: TreePeople;
}) {
  const meta = kindMeta[entry.kind];
  const Icon = meta.icon;
  const lines = fieldChanges(entry);
  /** Giá trị một trường; trường là người thì dẫn tới hồ sơ. */
  const value = (text: string, personId: string | undefined) =>
    personId ? (
      <PersonText treeId={treeId} parts={[{ label: text, personId }]} people={people} />
    ) : (
      text
    );
  const valueOf = (line: FieldChangeLine, side: "before" | "after") =>
    side === "before"
      ? value(line.before ?? "", line.beforePersonId)
      : value(line.after ?? "", line.afterPersonId);
  return (
    <li className="flex gap-3">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${meta.tone}`}>
        <Icon size={15} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="text-sm font-semibold text-ink">
          <PersonText treeId={treeId} parts={changeTitleParts(entry)} people={people} />
        </span>
        {lines.length > 0 && (
          <ul className="m-0 grid gap-0.5 p-0 text-[0.8rem] text-ink-muted">
            {lines.map((line) => (
              <li key={line.field} className="list-none">
                <span className="font-semibold text-ink-soft">{line.label}: </span>
                {line.hidden ? (
                  <span className="inline-flex items-center gap-1 italic">
                    <Lock size={11} /> đã đổi (trường Riêng tư)
                  </span>
                ) : line.before !== null && line.after !== null ? (
                  <>
                    <span className="line-through decoration-[#c9a49d]">
                      {valueOf(line, "before")}
                    </span>
                    {" → "}
                    <span className="text-ink">{valueOf(line, "after")}</span>
                  </>
                ) : (
                  <span>{line.after !== null ? valueOf(line, "after") : valueOf(line, "before")}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
