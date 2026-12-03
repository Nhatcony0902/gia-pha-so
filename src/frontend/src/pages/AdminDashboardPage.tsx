import { useQuery } from "@tanstack/react-query";
import { Ban, HardDrive, Network, Sparkles, UserPlus, Users, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import { AdminPage, DayBarChart, StatCard, TableState } from "../features/admin/AdminUi";
import { adminKeys, getAdminStats } from "../features/admin/api";
import { formatBytes, formatNumber } from "../features/admin/format";
import { surfaceCardClass } from "../lib/ui-classes";

export function AdminDashboardPage() {
  const stats = useQuery({ queryKey: adminKeys.stats(), queryFn: getAdminStats });
  const data = stats.data;
  return (
    <AdminPage
      title="Tổng quan"
      description="Số liệu toàn hệ thống. Quản trị viên chỉ thấy số lượng và dung lượng, không xem được nội dung cây, hồ sơ, ảnh hay hội thoại AI của người dùng."
    >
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
        <div className="grid gap-5">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
            <StatCard
              Icon={Users}
              label="Tài khoản"
              value={formatNumber(data.users.total)}
              hint={`${formatNumber(data.users.admins)} quản trị viên`}
            />
            <StatCard
              Icon={UserPlus}
              label="Tài khoản mới (30 ngày)"
              value={formatNumber(data.users.newLast30Days)}
            />
            <StatCard
              Icon={Ban}
              label="Đang bị khóa"
              value={`${formatNumber(data.users.suspended)} TK · ${formatNumber(data.trees.suspended)} GP`}
              hint="Tài khoản · gia phả"
            />
            <StatCard
              Icon={Network}
              label="Gia phả"
              value={formatNumber(data.trees.total)}
              hint={`${formatNumber(data.trees.public)} công khai`}
            />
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
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <DayBarChart title="Tài khoản mới theo ngày" data={data.newUsersByDay} />
            <DayBarChart title="Câu hỏi AI theo ngày" data={data.questionsByDay} />
          </div>
          <p className="m-0 text-sm text-ink-muted">
            Xử lý tài khoản ở trang <Link to="/admin/users">Người dùng</Link>, gia phả ở trang{" "}
            <Link to="/admin/trees">Gia phả</Link>. Mọi thao tác được ghi ở{" "}
            <Link to="/admin/audit-logs">Nhật ký</Link>.
          </p>
        </div>
      )}
    </AdminPage>
  );
}
