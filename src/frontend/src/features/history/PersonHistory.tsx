import { History } from "lucide-react";
import { compactSecondaryButtonClass, surfaceCardClass } from "../../lib/ui-classes";
import { CardHeader } from "../overview/CardHeader";
import { ChangeList } from "./ChangeList";
import { useTreeChanges } from "./useTreeChanges";

/** Thẻ lịch sử thay đổi của một người trên trang hồ sơ. */
export function PersonHistory({ treeId, personId }: { treeId: string; personId: string }) {
  const changes = useTreeChanges(treeId, { personId, limit: 30 });
  return (
    <section className={`${surfaceCardClass} p-5`}>
      <CardHeader
        Icon={History}
        title="Lịch sử thay đổi"
        to={`/trees/${treeId}/history`}
        linkLabel="Cả gia phả"
      />
      {changes.isLoading && <p className="m-0 text-sm text-ink-subtle">Đang tải…</p>}
      {!changes.isLoading && !changes.entries.length && (
        <p className="m-0 text-sm text-ink-subtle">Chưa có thay đổi nào được ghi lại.</p>
      )}
      <ChangeList treeId={treeId} entries={changes.entries} />
      {changes.hasNextPage && (
        <button
          type="button"
          className={`${compactSecondaryButtonClass} mt-4`}
          disabled={changes.isFetchingNextPage}
          onClick={() => void changes.fetchNextPage()}
        >
          {changes.isFetchingNextPage ? "Đang tải…" : "Xem thêm"}
        </button>
      )}
    </section>
  );
}
