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
import { Link } from "react-router-dom";
import { Avatar } from "../../components/ui/Avatar";
import { dayLabel } from "../../lib/date-range";
import { actorLine, changeTitle, fieldChanges, groupByBatch, type ChangeBatch } from "./describe";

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
 * thay đổi và giá trị trước/sau. `inTree`: người còn trong gia phả thì tên là link tới hồ sơ.
 */
export function ChangeList({
  treeId,
  entries,
  inTree,
}: {
  treeId: string;
  entries: TreeChangeEntry[];
  inTree: (personId: string) => boolean;
}) {
  const days: Array<{ day: string; batches: ChangeBatch[] }> = [];
  for (const batch of groupByBatch(entries)) {
    const day = dayLabel(new Date(batch.createdAt));
    const last = days.at(-1);
    if (last?.day === day) last.batches.push(batch);
    else days.push({ day, batches: [batch] });
  }
  return (
    <div className="grid gap-5">
      {days.map((group) => (
        <section key={group.day} className="grid gap-2">
          <h3 className="m-0 text-xs font-bold text-ink-subtle first-letter:uppercase">{group.day}</h3>
          {group.batches.map((batch) => (
            <BatchCard key={`${batch.batchId}-${batch.entries[0]!.id}`} treeId={treeId} batch={batch} inTree={inTree} />
          ))}
        </section>
      ))}
    </div>
  );
}

function BatchCard({
  treeId,
  batch,
  inTree,
}: {
  treeId: string;
  batch: ChangeBatch;
  inTree: (personId: string) => boolean;
}) {
  const first = batch.entries[0]!;
  return (
    <article className="grid gap-3 rounded-xl border border-border-default bg-white p-3">
      <header className="flex flex-wrap items-center gap-2 text-[0.8rem] text-ink-muted">
        <Avatar name={first.actor.name} size="xs" />
        <span className="font-semibold text-ink-soft">{actorLine(first)}</span>
        {first.approvedBy && (
          <ClipboardCheck size={13} className="text-accent-deep" aria-label="Đã qua duyệt" />
        )}
        {first.source === "AI_IMPORT" && <FileUp size={13} aria-label="Nhập từ tài liệu" />}
        <span aria-hidden="true">·</span>
        <time dateTime={first.createdAt}>{timeOf(first.createdAt)}</time>
        {batch.entries.length > 1 && (
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[0.72rem] font-semibold">
            {batch.entries.length} thay đổi
          </span>
        )}
      </header>
      {first.note && <p className="m-0 text-sm text-ink-muted italic">“{first.note}”</p>}
      <ol className="m-0 grid list-none gap-2.5 p-0">
        {batch.entries.map((entry) => (
          <ChangeRow key={entry.id} treeId={treeId} entry={entry} inTree={inTree} />
        ))}
      </ol>
    </article>
  );
}

function ChangeRow({
  treeId,
  entry,
  inTree,
}: {
  treeId: string;
  entry: TreeChangeEntry;
  inTree: (personId: string) => boolean;
}) {
  const meta = kindMeta[entry.kind];
  const Icon = meta.icon;
  const lines = fieldChanges(entry);
  const personLink =
    entry.entityType === "PERSON" && inTree(entry.entityId)
      ? `/trees/${treeId}/persons/${entry.entityId}`
      : null;
  return (
    <li className="flex gap-3">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${meta.tone}`}>
        <Icon size={15} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="text-sm font-semibold text-ink">
          {personLink ? (
            <Link to={personLink} className="text-ink no-underline hover:underline">
              {changeTitle(entry)}
            </Link>
          ) : (
            changeTitle(entry)
          )}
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
                    <span className="line-through decoration-[#c9a49d]">{line.before}</span>
                    {" → "}
                    <span className="text-ink">{line.after}</span>
                  </>
                ) : (
                  <span>{line.after ?? line.before}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
