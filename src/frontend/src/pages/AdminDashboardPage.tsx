import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AdminStats, AdminTrendRange } from "@family-tree/shared-types";
import { HardDrive, ScanFace, Sparkles, ThumbsUp, TriangleAlert, UsersRound } from "lucide-react";
import { useState } from "react";
import {
  CHART_COLORS,
  DonutChart,
  SplitBar,
  StackedTimeChart,
  TimeBarChart,
  TREND_RANGE_OPTIONS,
  TrendRangeSelect,
  chartGridColumns,
  timeChartMinWidth,
  timePlotMinWidth,
} from "../features/admin/AdminCharts";
import { AdminPage, StatCard, TableState } from "../features/admin/AdminUi";
import { adminKeys, getAdminStats, getAdminTrends } from "../features/admin/api";
import { formatBytes, formatBytesCompact, formatNumber, formatPercent } from "../features/admin/format";
import { surfaceCardClass } from "../lib/ui-classes";

const KIND_LABELS: Record<AdminStats["assetsByKind"][number]["kind"], string> = {
  IMAGE: "Ảnh",
  VIDEO: "Video",
  DOCUMENT: "Tài liệu",
  LINK: "Liên kết",
};
const KIND_COLORS: Record<string, string> = {
  IMAGE: CHART_COLORS.amber,
  VIDEO: CHART_COLORS.rose,
  DOCUMENT: CHART_COLORS.violet,
  LINK: CHART_COLORS.muted,
};

/** Thẻ số giãn đều cho kín bề ngang (auto-fit gộp các cột trống, auto-fill thì để trống). */
const cardGridClass = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3";
/** Lưới một cột không nở theo nội dung (mặc định cột lưới rộng bằng phần tử con dài nhất). */
const singleColumnClass = "grid-cols-[minmax(0,1fr)]";
/** Bề rộng tối thiểu của thẻ biểu đồ tròn (vòng + chú thích "Tài liệu (643)  610 MB  42%"). */
const DONUT_MIN_WIDTH = 260;

/**
 * Trang Tổng quan: thẻ số cho con số đơn lẻ, biểu đồ tròn cho cơ cấu (tài khoản, gia phả, dung
 * lượng), biểu đồ cột cho xu hướng 30 ngày. Chỉ số lượng và dung lượng, không có nội dung.
 */
export function AdminDashboardPage() {
  const stats = useQuery({ queryKey: adminKeys.stats(), queryFn: getAdminStats });
  const data = stats.data;
  return (
    <AdminPage title="Tổng quan">
      {!data ? (
        <section className={surfaceCardClass}>
          <TableState
            isLoading={stats.isLoading}
            error={stats.error}
            isEmpty={false}
            emptyText=""
            onRetry={() => stats.refetch()}
          />
        </section>
      ) : (
        <Dashboard data={data} />
      )}
    </AdminPage>
  );
}

function Dashboard({ data }: { data: AdminStats }) {
  return (
    <div className={`grid gap-5 ${singleColumnClass}`}>
      <div className={cardGridClass}>
        <StatCard Icon={UsersRound} label="Người trong các gia phả" value={formatNumber(data.persons)} />
        <StatCard
          Icon={HardDrive}
          label="Tư liệu đã tải lên"
          value={formatBytes(data.assets.bytes)}
          hint={`${formatNumber(data.assets.count)} tư liệu`}
        />
        <StatCard
          Icon={Sparkles}
          label="Câu hỏi AI hôm nay"
          value={formatNumber(data.ai.questionsToday)}
          hint={`${formatNumber(data.ai.questionsLast30Days)} câu trong 30 ngày`}
        />
        <StatCard
          Icon={TriangleAlert}
          label="Câu trả lời AI lỗi (30 ngày)"
          value={formatPercent(data.aiAnswers.errorRate)}
          hint={`${formatNumber(data.aiAnswers.errors)} lỗi · ${formatNumber(data.aiAnswers.stopped)} bị dừng / ${formatNumber(data.aiAnswers.total)} câu trả lời`}
        />
        <StatCard
          Icon={ThumbsUp}
          label="Đánh giá câu trả lời AI (30 ngày)"
          value={formatPercent(data.aiFeedback.upRate)}
          hint={`${formatNumber(data.aiFeedback.up)} hữu ích · ${formatNumber(data.aiFeedback.down)} chưa tốt`}
        >
          <SplitBar
            label={`${formatNumber(data.aiFeedback.up)} hữu ích, ${formatNumber(data.aiFeedback.down)} chưa tốt`}
            parts={[
              { value: data.aiFeedback.up, color: CHART_COLORS.success },
              { value: data.aiFeedback.down, color: CHART_COLORS.danger },
            ]}
          />
        </StatCard>
        <StatCard
          Icon={ScanFace}
          label="Nhận diện khuôn mặt"
          value={`${formatNumber(data.faceJobs.pending)} ảnh chờ`}
          hint={data.faceJobs.failed ? `${formatNumber(data.faceJobs.failed)} ảnh lỗi` : "Không có ảnh lỗi"}
          hintTone={data.faceJobs.failed ? "danger" : "muted"}
        />
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: chartGridColumns(DONUT_MIN_WIDTH) }}>
        <DonutChart
          title="Tài khoản theo trạng thái"
          centerValue={formatNumber(data.users.total)}
          centerLabel="tài khoản"
          segments={[
            { key: "active", label: "Hoạt động", value: data.users.total - data.users.suspended, color: CHART_COLORS.teal },
            { key: "suspended", label: "Bị khóa", value: data.users.suspended, color: CHART_COLORS.danger },
          ]}
        />
        <DonutChart
          title="Gia phả theo trạng thái"
          centerValue={formatNumber(data.trees.total)}
          centerLabel="gia phả"
          segments={[
            { key: "private", label: "Riêng tư", value: data.trees.activePrivate, color: CHART_COLORS.indigo },
            { key: "public", label: "Công khai", value: data.trees.activePublic, color: CHART_COLORS.sky },
            { key: "suspended", label: "Bị khóa", value: data.trees.suspended, color: CHART_COLORS.danger },
          ]}
        />
        <DonutChart
          title="Dung lượng theo loại"
          centerValue={formatBytes(data.assets.bytes)}
          centerLabel={`${formatNumber(data.assets.count)} tư liệu`}
          format={formatBytes}
          // Đủ 4 loại; liên kết không tốn dung lượng nên luôn 0 B, 0% và không có trên vòng.
          segments={data.assetsByKind.map((row) => ({
            key: row.kind,
            label: `${KIND_LABELS[row.kind]} (${formatNumber(row.count)})`,
            value: row.bytes,
            color: KIND_COLORS[row.kind]!,
          }))}
        />
      </div>

      <Trends />
    </div>
  );
}

/** Biểu đồ theo thời gian: một ô chọn khoảng thời gian dùng chung cho cả bốn biểu đồ. */
function Trends() {
  const [range, setRange] = useState<AdminTrendRange>("30d");
  const trends = useQuery({
    queryKey: adminKeys.trends(range),
    queryFn: () => getAdminTrends(range),
    placeholderData: keepPreviousData,
  });
  const data = trends.data;
  const rangeText = TREND_RANGE_OPTIONS.find((option) => option.value === range)!.description;
  // Một bề rộng tối thiểu chung cho bốn biểu đồ (cùng số cột): theo nhãn trục và số dài nhất trên
  // cột. Không đủ chỗ cho hai biểu đồ một hàng thì lưới tự xuống một biểu đồ một hàng.
  const plotMinWidth = data
    ? timePlotMinWidth(
        data.buckets,
        Math.max(
          ...data.newUsers.map((value) => formatNumber(value).length),
          ...data.newTrees.map((value) => formatNumber(value).length),
          ...data.answers.map((row) => formatNumber(row.done + row.error + row.stopped).length),
          ...data.uploadBytes.map((value) => formatBytesCompact(value).length),
        ),
      )
    : 0;
  return (
    <section className={`grid gap-3 ${singleColumnClass}`} aria-labelledby="admin-trends">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-trends" className="m-0 font-display text-lg">
          Xu hướng
        </h2>
        <TrendRangeSelect value={range} onChange={setRange} />
      </header>
      {!data ? (
        <section className={surfaceCardClass}>
          <TableState
            isLoading={trends.isLoading}
            error={trends.error}
            isEmpty={false}
            emptyText=""
            onRetry={() => trends.refetch()}
          />
        </section>
      ) : (
        <div
          className={`grid gap-3 transition-opacity ${trends.isPlaceholderData ? "opacity-60" : ""}`}
          style={{ gridTemplateColumns: chartGridColumns(timeChartMinWidth(plotMinWidth)) }}
        >
          <TimeBarChart
            title="Tài khoản mới"
            seriesLabel="Tài khoản đăng ký"
            color={CHART_COLORS.teal}
            buckets={data.buckets}
            values={data.newUsers}
            rangeText={rangeText}
            plotMinWidth={plotMinWidth}
          />
          <TimeBarChart
            title="Gia phả mới"
            seriesLabel="Gia phả được tạo"
            color={CHART_COLORS.indigo}
            buckets={data.buckets}
            values={data.newTrees}
            rangeText={rangeText}
            plotMinWidth={plotMinWidth}
          />
          <StackedTimeChart
            title="Câu trả lời AI"
            buckets={data.buckets}
            values={data.answers}
            rangeText={rangeText}
            plotMinWidth={plotMinWidth}
            series={[
              { key: "done", label: "Thành công", color: CHART_COLORS.violet },
              { key: "error", label: "Lỗi", color: CHART_COLORS.danger },
              { key: "stopped", label: "Bị dừng", color: CHART_COLORS.muted },
            ]}
          />
          <TimeBarChart
            title="Dung lượng tải lên"
            seriesLabel="Dung lượng tư liệu mới"
            color={CHART_COLORS.amber}
            buckets={data.buckets}
            values={data.uploadBytes}
            rangeText={rangeText}
            plotMinWidth={plotMinWidth}
            format={formatBytes}
            formatShort={formatBytesCompact}
          />
        </div>
      )}
    </section>
  );
}
