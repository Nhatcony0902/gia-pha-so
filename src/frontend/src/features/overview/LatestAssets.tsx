import type { AssetKindGroup } from "@family-tree/shared-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Images } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { surfaceCardClass } from "../../lib/ui-classes";
import { getArchive, getArchiveSummary } from "../archive/api";
import { kindGroupLabel } from "../archive/asset-utils";
import { AssetTile } from "../archive/AssetTile";
import { AssetViewer } from "../archive/AssetViewer";
import { CardHeader } from "./CardHeader";

const LIMIT = 6;
const kinds: AssetKindGroup[] = ["MEDIA", "DOCUMENT", "LINK"];

/** Thẻ "Kho lưu trữ" ở trang Tổng quan: vài ảnh, tài liệu, liên kết mới nhất, bấm để xem nhanh. */
export function LatestAssets({ treeId }: { treeId: string }) {
  const client = useQueryClient();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  // Cùng khóa đầu ["archive", treeId] với trang Kho lưu trữ, để thêm/sửa/xóa ở đó làm mới cả thẻ này.
  const latest = useQuery({
    queryKey: ["archive", treeId, "latest", LIMIT],
    queryFn: () => getArchive(treeId, { limit: LIMIT, sort: "newest" }),
    enabled: Boolean(treeId),
  });
  const summary = useQuery({
    queryKey: ["archive-summary", treeId],
    queryFn: () => getArchiveSummary(treeId),
    enabled: Boolean(treeId),
  });
  const assets = latest.data?.assets ?? [];
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["archive", treeId] }),
      client.invalidateQueries({ queryKey: ["archive-summary", treeId] }),
    ]);
  const counts = summary.data
    ? kinds
        .filter((kind) => summary.data.kinds[kind])
        .map((kind) => `${summary.data.kinds[kind]} ${kindGroupLabel[kind].toLocaleLowerCase("vi")}`)
        .join(" · ")
    : null;

  return (
    <section className={`${surfaceCardClass} h-full p-5`}>
      <CardHeader
        Icon={Images}
        title="Kho lưu trữ"
        subtitle={
          summary.data?.total
            ? `${summary.data.total} tư liệu${counts ? `: ${counts}` : ""}`
            : "Ảnh, video, tài liệu và liên kết của dòng họ"
        }
        to={`/trees/${treeId}/archive`}
      />
      {latest.isLoading ? (
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
          {Array.from({ length: LIMIT }, (_, index) => (
            <div
              key={index}
              className="aspect-square animate-[skeleton-pulse_1.2s_infinite_alternate] rounded-lg bg-surface-raised"
            />
          ))}
        </div>
      ) : latest.isError ? (
        <p className="m-0 text-sm text-ink-subtle">
          Không tải được tư liệu.{" "}
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 font-bold text-accent-deep"
            onClick={() => latest.refetch()}
          >
            Thử lại
          </button>
        </p>
      ) : assets.length ? (
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
          {assets.map((asset, index) => (
            <AssetTile key={asset.id} asset={asset} onOpen={() => setViewerIndex(index)} />
          ))}
        </div>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border-default py-8 text-center">
          <Images size={26} className="text-ink-subtle" />
          <p className="m-0 text-sm text-ink-subtle">Chưa có ảnh, tài liệu hay liên kết nào.</p>
          <Link
            to={`/trees/${treeId}/archive`}
            className="text-sm font-bold text-accent-deep no-underline underline-offset-4 hover:text-[#70470d] hover:underline"
          >
            Mở kho lưu trữ
          </Link>
        </div>
      )}
      {viewerIndex !== null && assets[viewerIndex] && (
        <AssetViewer
          assets={assets}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          place={{ treeId }}
          treeId={treeId}
          onChanged={() => void refresh()}
          onDeleted={() => {
            void refresh();
            setViewerIndex(null);
          }}
        />
      )}
    </section>
  );
}
