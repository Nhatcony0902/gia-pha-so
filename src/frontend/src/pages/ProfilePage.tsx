import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  HideablePersonField,
  MyProfileResponse,
  ProfileLinkedPerson,
} from "@family-tree/shared-types";
import { Edit3, Eye, EyeOff, Mail, Save, Unlink } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import {
  getMyInvitations,
  getMyProfile,
  roleLabel,
  unlinkMember,
  updateMyAccount,
  updateMyVisibility,
} from "../features/sharing/api";
import {
  hideableFieldLabel,
  SENSITIVE_FIELDS,
} from "../features/sharing/person-fields";
import { personLabel } from "../lib/person-label";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formFieldClass,
  formLabelClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const pageHeaderClass =
  "z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-5 md:-mx-8";
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

export function ProfilePage() {
  const profile = useQuery({ queryKey: ["my-profile"], queryFn: getMyProfile });
  const invitations = useQuery({
    queryKey: ["my-invitations"],
    queryFn: getMyInvitations,
  });

  return (
    <main className="min-h-[calc(100vh-4.5rem)] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[{ label: "Trang chủ", to: "/" }, { label: "Trang cá nhân" }]}
        headerClassName={pageHeaderClass}
      />
      <PageHeading title="Trang cá nhân" className="mb-5" />
      {profile.isLoading && <p>Đang tải…</p>}
      {profile.isError && (
        <p className="text-[#8d3d32]">{errorText(profile.error)}</p>
      )}
      {profile.data && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,0.9fr)_minmax(0,1.6fr)]">
          <div className="grid gap-5">
            <AccountCard />
            {(invitations.data?.invitations.length ?? 0) > 0 && (
              <section className={`${surfaceCardClass} p-5`}>
                <h2 className="mt-0 mb-3 font-display text-xl">
                  Lời mời đang chờ
                </h2>
                <div className="grid gap-2">
                  {invitations.data!.invitations.map((invitation) => (
                    <Link
                      key={invitation.id}
                      to={`/invitations/${invitation.id}`}
                      className="flex items-center gap-3 rounded-xl border border-border-default bg-white p-3 text-ink no-underline hover:border-accent"
                    >
                      <Mail size={18} className="shrink-0 text-accent-deep" />
                      <span className="min-w-0 text-sm">
                        <strong className="block truncate">
                          {invitation.tree.name}
                        </strong>
                        <span className="text-ink-subtle">
                          {invitation.invitedBy.name} mời
                          {invitation.person
                            ? ` · Hồ sơ ${personLabel(invitation.person)}`
                            : ""}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            <section className={`${surfaceCardClass} p-5`}>
              <h2 className="mt-0 mb-3 font-display text-xl">Gia phả của tôi</h2>
              {!profile.data.trees.length && (
                <p className="m-0 text-sm text-ink-subtle">
                  Bạn chưa tham gia gia phả nào.
                </p>
              )}
              <div className="grid gap-2">
                {profile.data.trees.map(({ tree, person }) => (
                  <Link
                    key={tree.id}
                    to={`/trees/${tree.id}/overview`}
                    className="rounded-xl border border-border-default bg-white p-3 text-sm text-ink no-underline hover:border-accent"
                  >
                    <strong className="block">{tree.name}</strong>
                    <span className="text-ink-subtle">
                      {roleLabel[tree.myRole]}
                      {person ? ` · Hồ sơ: ${personLabel(person)}` : ""}
                      {tree.canCreateEvent && tree.myRole !== "OWNER"
                        ? " · Được tạo sự kiện"
                        : ""}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          </div>
          <div className="grid gap-5">
            {!profile.data.persons.length && (
              <section className={`${surfaceCardClass} p-5`}>
                <h2 className="mt-0 mb-2 font-display text-xl">
                  Hồ sơ cá nhân
                </h2>
                <p className="m-0 text-sm text-ink-subtle">
                  Tài khoản chưa liên kết với hồ sơ nào. Khi trưởng họ hoặc
                  người quản lý nhánh mời bạn liên kết, lời mời sẽ hiện ở đây và
                  trong thông báo.
                </p>
              </section>
            )}
            {profile.data.persons.map((linked) => (
              <LinkedPersonCard
                key={linked.person.id}
                linked={linked}
                trees={profile.data.trees}
              />
            ))}
          </div>
        </div>
      )}
    </main>
  );
}

function AccountCard() {
  const { user } = useAuth();
  const client = useQueryClient();
  const notice = useNotifications();
  const profile = useQuery({ queryKey: ["my-profile"], queryFn: getMyProfile });
  const account = profile.data?.user ?? user;
  const [name, setName] = useState(account?.name ?? "");
  const [editing, setEditing] = useState(false);
  useEffect(() => setName(account?.name ?? ""), [account?.name]);
  const save = useMutation({
    mutationFn: () => updateMyAccount({ name: name.trim() }),
    onSuccess: () => {
      setEditing(false);
      client.invalidateQueries({ queryKey: ["my-profile"] });
      notice.toast("Đã lưu tài khoản", "success");
    },
    onError: (error) => notice.alert("Không thể lưu", errorText(error)),
  });
  if (!account) return null;
  return (
    <section className={`${surfaceCardClass} grid gap-3 p-5`}>
      <div className="flex items-center gap-3">
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-accent font-bold text-ink [&_img]:size-full [&_img]:object-cover">
          {account.avatarUrl ? (
            <img src={account.avatarUrl} alt="" referrerPolicy="no-referrer" />
          ) : (
            account.name[0]
          )}
        </span>
        <div className="min-w-0">
          <h2 className="m-0 truncate font-display text-xl">{account.name}</h2>
          <p className="m-0 truncate text-sm text-ink-subtle">{account.email}</p>
        </div>
      </div>
      {editing ? (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <label className={formLabelClass}>
            Tên hiển thị
            <input
              className={formFieldClass}
              value={name}
              maxLength={120}
              required
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => setEditing(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              className={compactPrimaryButtonClass}
              disabled={save.isPending || !name.trim()}
            >
              <Save size={15} /> Lưu
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className={`${compactSecondaryButtonClass} justify-self-start`}
          onClick={() => setEditing(true)}
        >
          <Edit3 size={15} /> Đổi tên hiển thị
        </button>
      )}
      <p className="m-0 text-xs text-ink-subtle">
        Email dùng để đăng nhập và nhận lời mời, không đổi được ở đây.
      </p>
    </section>
  );
}

function LinkedPersonCard({
  linked,
  trees,
}: {
  linked: ProfileLinkedPerson;
  trees: MyProfileResponse["trees"];
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const notice = useNotifications();
  const person = linked.person;
  const [hidden, setHidden] = useState<HideablePersonField[]>(
    person.hiddenFields ?? [],
  );
  useEffect(() => setHidden(person.hiddenFields ?? []), [person.hiddenFields]);
  const linkedTrees = trees.filter(({ tree }) =>
    linked.treeIds.includes(tree.id),
  );
  const anyPublic = linkedTrees.some(({ tree }) => tree.visibility === "PUBLIC");
  const dirty =
    [...hidden].sort().join() !== [...(person.hiddenFields ?? [])].sort().join();
  const save = useMutation({
    mutationFn: () => updateMyVisibility(person.id, hidden),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["my-profile"] });
      client.invalidateQueries({ queryKey: ["person"] });
      notice.toast("Đã lưu cài đặt hiển thị", "success");
    },
    onError: (error) => notice.alert("Không thể lưu", errorText(error)),
  });
  const unlink = useMutation({
    mutationFn: (treeId: string) => unlinkMember(treeId, user!.id),
    onSuccess: () => {
      for (const key of ["my-profile", "trees", "tree-graph", "person"])
        client.invalidateQueries({ queryKey: [key] });
      notice.toast("Đã gỡ liên kết hồ sơ", "success");
    },
    onError: (error) => notice.alert("Không thể gỡ liên kết", errorText(error)),
  });
  const toggle = async (key: HideablePersonField) => {
    const isHidden = hidden.includes(key);
    if (isHidden && SENSITIVE_FIELDS.includes(key)) {
      const accepted = await notice.confirm(
        `Hiện ${hideableFieldLabel[key].toLowerCase()}?`,
        `Thông tin này sẽ hiển thị cho mọi thành viên của gia phả${
          anyPublic
            ? ". Có gia phả đang công khai nên người chưa đăng nhập cũng sẽ thấy"
            : ""
        }.`,
      );
      if (!accepted) return;
    }
    setHidden((current) =>
      isHidden ? current.filter((item) => item !== key) : [...current, key],
    );
  };
  const firstTreeId = linked.treeIds[0]!;
  return (
    <section className={`${surfaceCardClass} grid gap-4 p-5`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="m-0 text-xs font-bold tracking-[0.13em] text-accent uppercase">
            Hồ sơ của tôi
          </p>
          <h2 className="m-0 font-display text-2xl">{personLabel(person)}</h2>
          <p className="m-0 text-sm text-ink-subtle">
            Có trong: {linkedTrees.map(({ tree }) => tree.name).join(", ")}
          </p>
        </div>
        <Link
          to={`/trees/${firstTreeId}/persons/${person.id}`}
          className={compactPrimaryButtonClass}
        >
          <Edit3 size={15} /> Sửa thông tin
        </Link>
      </header>
      <div>
        <h3 className="mt-0 mb-1 font-display text-lg">Thông tin hiển thị</h3>
        <p className="mt-0 mb-3 text-sm text-ink-subtle">
          Trường đang ẩn chỉ bạn thấy, kể cả trưởng họ cũng không thấy. Áp dụng
          ở mọi gia phả có hồ sơ này, trong cuốn gia phả PDF và trong trả lời
          của chatbot.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(hideableFieldLabel) as HideablePersonField[]).map(
            (key) => {
              const isHidden = hidden.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => void toggle(key)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${isHidden ? "border-[#e7c98f] bg-[#fff8e9]" : "border-border-default bg-white"}`}
                >
                  <span>
                    {hideableFieldLabel[key]}
                    {SENSITIVE_FIELDS.includes(key) && (
                      <small className="ml-1 text-ink-subtle">(nhạy cảm)</small>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold">
                    {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                    {isHidden ? "Ẩn" : "Hiện"}
                  </span>
                </button>
              );
            },
          )}
        </div>
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            className={compactPrimaryButtonClass}
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate()}
          >
            <Save size={15} /> {save.isPending ? "Đang lưu…" : "Lưu hiển thị"}
          </button>
        </div>
      </div>
      <div className="rounded-xl border border-[#d9a49d] bg-[#fff8f6] p-3 text-sm">
        <strong>Gỡ liên kết.</strong> Sau khi gỡ, người khác có quyền sẽ sửa được
        hồ sơ này. Nếu đây là liên kết cuối cùng của bạn với hồ sơ, dữ liệu các
        trường đang ẩn sẽ bị xóa vĩnh viễn.
        <div className="mt-2 flex flex-wrap gap-2">
          {linkedTrees.map(({ tree }) => (
            <button
              key={tree.id}
              type="button"
              className={compactSecondaryButtonClass}
              disabled={unlink.isPending}
              onClick={async () => {
                if (
                  await notice.confirm(
                    "Gỡ liên kết hồ sơ",
                    `Gỡ tài khoản của bạn khỏi hồ sơ ${personLabel(person)} trong ${tree.name}? Nếu đây là liên kết cuối cùng, dữ liệu các trường đang ẩn sẽ bị xóa vĩnh viễn.`,
                  )
                )
                  unlink.mutate(tree.id);
              }}
            >
              <Unlink size={15} /> Gỡ ở {tree.name}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
