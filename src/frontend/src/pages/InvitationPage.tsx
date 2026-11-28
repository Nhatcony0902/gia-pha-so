import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar } from "../components/PageHeader";
import {
  acceptInvitation,
  declineInvitation,
  getMyInvitation,
} from "../features/sharing/api";
import { invitationStatusLabel } from "../features/sharing/ShareDialog";
import { personLabel } from "../lib/person-label";
import {
  primaryButtonClass,
  secondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

/** Trang chấp nhận lời mời: chỉ tài khoản đăng nhập đúng email được mời mở được. */
export function InvitationPage() {
  const { invitationId = "" } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const notice = useNotifications();
  const { user } = useAuth();
  const invitation = useQuery({
    queryKey: ["my-invitation", invitationId],
    queryFn: () => getMyInvitation(invitationId),
    retry: false,
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["trees"] });
    client.invalidateQueries({ queryKey: ["my-invitations"] });
    client.invalidateQueries({ queryKey: ["my-profile"] });
    client.invalidateQueries({ queryKey: ["app-notifications"] });
  };
  const accept = useMutation({
    mutationFn: () => acceptInvitation(invitationId),
    onSuccess: (result) => {
      refresh();
      notice.toast("Đã chấp nhận lời mời", "success");
      navigate(`/trees/${result.treeId}/overview`, { replace: true });
    },
    onError: (error) =>
      notice.alert(
        "Không thể chấp nhận lời mời",
        error instanceof Error ? error.message : "Vui lòng thử lại",
      ),
  });
  const decline = useMutation({
    mutationFn: () => declineInvitation(invitationId),
    onSuccess: () => {
      refresh();
      client.invalidateQueries({ queryKey: ["my-invitation", invitationId] });
      notice.toast("Đã từ chối lời mời", "success");
    },
    onError: (error) =>
      notice.alert(
        "Không thể từ chối",
        error instanceof Error ? error.message : "Vui lòng thử lại",
      ),
  });

  let content;
  if (invitation.isLoading) content = <p>Đang mở lời mời…</p>;
  else if (invitation.isError || !invitation.data)
    content = (
      <>
        <h1 className="m-0 font-display text-2xl">Không mở được lời mời</h1>
        <p className="m-0 text-ink-muted">
          {invitation.error instanceof Error
            ? invitation.error.message
            : "Lời mời không tồn tại."}{" "}
          Bạn đang đăng nhập bằng <strong>{user?.email}</strong>.
        </p>
        <Link to="/profile" className={secondaryButtonClass}>
          Về trang cá nhân
        </Link>
      </>
    );
  else {
    const data = invitation.data;
    const pending = data.status === "PENDING";
    content = (
      <>
        {data.tree.coverUrl && (
          <img
            src={data.tree.coverUrl}
            alt=""
            className="-mx-6 -mt-6 mb-2 h-36 w-[calc(100%+3rem)] max-w-none object-cover"
          />
        )}
        <p className="m-0 text-xs font-bold tracking-[0.13em] text-accent uppercase">
          Lời mời tham gia gia phả
        </p>
        <h1 className="m-0 font-display text-3xl leading-tight">
          {data.tree.name}
        </h1>
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
          {data.tree.originPlace && <span>{data.tree.originPlace}</span>}
          <span className="inline-flex items-center gap-1">
            <Users size={14} /> {data.tree.personCount} người trong gia phả
          </span>
        </p>
        <p className="m-0">
          <strong>{data.invitedBy.name}</strong> mời bạn tham gia gia phả.
          {data.person && (
            <>
              {" "}
              Tài khoản của bạn sẽ được liên kết với hồ sơ{" "}
              <strong>{personLabel(data.person)}</strong>. Sau đó chỉ bạn sửa
              được thông tin của hồ sơ này, và bạn quản lý được con cháu của
              mình.
            </>
          )}
        </p>
        {(data.branchGrants.length > 0 || data.canCreateEvent) && (
          <ul className="m-0 grid gap-1 pl-5 text-sm">
            {data.branchGrants.map((person) => (
              <li key={`b-${person.id}`}>
                Quản lý nhánh <strong>{personLabel(person)}</strong>
              </li>
            ))}
            {data.canCreateEvent && <li>Tạo sự kiện của dòng họ</li>}
          </ul>
        )}
        {!data.canContributeArchive && (
          <p className="m-0 text-sm text-ink-muted">
            Bạn chưa được tải tư liệu thẳng lên kho lưu trữ của gia phả này. Ảnh,
            tài liệu trong hồ sơ của bạn vẫn hiện trong kho nếu bạn bật hiện.
          </p>
        )}
        {data.person && data.profileOverwrites.length > 0 && pending && (
          <div className="rounded-xl border border-[#e7c98f] bg-[#fff8e9] p-3 text-sm text-[#7a571e]">
            <strong>Hồ sơ trong gia phả sẽ được cập nhật theo trang cá nhân.</strong>{" "}
            Khi chấp nhận, các thông tin sau của hồ sơ{" "}
            {personLabel(data.person)} sẽ được thay bằng thông tin trên trang cá
            nhân của bạn: {data.profileOverwrites.join(", ")}. Các trường bạn
            để trống trên trang cá nhân sẽ lấy theo hồ sơ.{" "}
            <Link to="/profile">Xem trang cá nhân</Link>
          </div>
        )}
        {pending ? (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={primaryButtonClass}
              disabled={accept.isPending || decline.isPending}
              onClick={() => accept.mutate()}
            >
              {accept.isPending ? "Đang chấp nhận…" : "Chấp nhận"}
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={accept.isPending || decline.isPending}
              onClick={async () => {
                if (
                  await notice.confirm(
                    "Từ chối lời mời",
                    "Người mời sẽ được thông báo. Họ có thể gửi lại lời mời sau.",
                  )
                )
                  decline.mutate();
              }}
            >
              Từ chối
            </button>
          </div>
        ) : (
          <p className="m-0 rounded-xl border border-border-default bg-[#f3f6f4] p-3 text-sm">
            Trạng thái: {invitationStatusLabel[data.status]}.
            {data.alreadyMember && (
              <>
                {" "}
                <Link to={`/trees/${data.tree.id}/overview`}>Mở gia phả</Link>
              </>
            )}
          </p>
        )}
      </>
    );
  }

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[
          { label: "Thông tin cá nhân", to: "/profile" },
          { label: "Lời mời" },
        ]}
        headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-5 md:-mx-8"
      />
      <section
        className={`${surfaceCardClass} mx-auto grid max-w-xl gap-4 overflow-hidden p-6`}
      >
        {content}
      </section>
    </main>
  );
}
