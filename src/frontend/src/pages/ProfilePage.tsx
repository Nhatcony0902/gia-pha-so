import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  HideablePersonField,
  MyProfileResponse,
  ProfileLinkedPerson,
} from "@family-tree/shared-types";
import { Camera, Edit3, Info, Mail, Save, Unlink, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { getMyAssets, uploadProfileAvatar } from "../features/archive/api";
import { ProfileAssets } from "../features/archive/ProfileAssets";
import {
  ProfileSections,
  toggleHiddenField,
  toProfileForm,
  toProfilePayload,
  type ProfileFormState,
} from "../features/person-profile/ProfileForm";
import {
  getMyInvitations,
  getMyProfile,
  roleLabel,
  saveMyProfile,
  unlinkMember,
  updateMyAccount,
} from "../features/sharing/api";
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

/**
 * Trang cá nhân: mọi tài khoản đều có hồ sơ đầy đủ như hồ sơ thành viên. Đã liên kết hồ sơ trong
 * gia phả thì sửa ở đây cập nhật luôn hồ sơ đó; gỡ liên kết thì hồ sơ ở đây vẫn còn.
 */
export function ProfilePage() {
  const client = useQueryClient();
  const notice = useNotifications();
  const profile = useQuery({ queryKey: ["my-profile"], queryFn: getMyProfile });
  const invitations = useQuery({
    queryKey: ["my-invitations"],
    queryFn: getMyInvitations,
  });
  const assets = useQuery({ queryKey: ["my-assets"], queryFn: getMyAssets });
  const details = profile.data?.details;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ProfileFormState>({});
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  useEffect(() => {
    if (details && !editing) setForm(toProfileForm(details));
  }, [details, editing]);

  const anyPublic = Boolean(
    profile.data?.trees.some(
      ({ tree, person }) => person && tree.visibility === "PUBLIC",
    ),
  );
  const linkedTrees = (profile.data?.trees ?? []).filter(({ person }) => person);

  const save = useMutation({
    mutationFn: () => {
      const payload = toProfilePayload(form);
      if (!String(payload.fullName ?? "").trim())
        throw new Error("Họ và tên không được để trống");
      return saveMyProfile(payload);
    },
    onSuccess: async () => {
      // Tải lại trước rồi mới thoát chế độ sửa, để form không nháy về giá trị cũ.
      for (const key of ["my-profile", "person", "trees", "tree-graph", "tree-persons"])
        await client.invalidateQueries({ queryKey: [key] });
      setEditing(false);
      notice.toast(
        linkedTrees.length
          ? "Đã lưu hồ sơ và cập nhật các hồ sơ đã liên kết"
          : "Đã lưu hồ sơ cá nhân",
        "success",
      );
    },
    onError: (error) => notice.alert("Không thể lưu", errorText(error)),
  });

  const changeAvatar = async (file: File) => {
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadProfileAvatar(file);
      setForm((current) => ({
        ...current,
        avatarUrl: uploaded.url,
        avatarPublicId: uploaded.publicId,
      }));
      setEditing(true);
      notice.toast("Ảnh đại diện đã sẵn sàng, hãy bấm Lưu", "success");
    } catch (error) {
      notice.alert("Không thể tải ảnh", errorText(error));
    } finally {
      setUploadingAvatar(false);
    }
  };

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[{ label: "Thông tin cá nhân" }]}
        headerClassName={pageHeaderClass}
      >
        {details && (
          <div className="flex gap-2">
            {editing ? (
              <>
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={save.isPending}
                  onClick={() => {
                    setForm(toProfileForm(details));
                    setEditing(false);
                  }}
                >
                  <X size={16} /> Hủy
                </button>
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={save.isPending}
                  onClick={() => save.mutate()}
                >
                  <Save size={16} /> {save.isPending ? "Đang lưu…" : "Lưu hồ sơ"}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={compactPrimaryButtonClass}
                onClick={() => setEditing(true)}
              >
                <Edit3 size={16} /> Sửa hồ sơ
              </button>
            )}
          </div>
        )}
      </PageBreadcrumbBar>
      <PageHeading title="Thông tin cá nhân" className="mb-5" />
      {profile.isLoading && <p>Đang tải…</p>}
      {profile.isError && (
        <p className="text-[#8d3d32]">{errorText(profile.error)}</p>
      )}
      {profile.data && details && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,0.95fr)_minmax(0,1.65fr)]">
          <aside className="grid gap-5">
            <AccountCard />
            <section
              className={`${surfaceCardClass} flex flex-col items-center gap-3 p-5 text-center`}
            >
              <div className="relative grid size-28 shrink-0 place-items-center overflow-hidden rounded-full bg-[#dbe6e0] font-display text-3xl font-bold text-ink-soft">
                {form.avatarUrl ? (
                  <img
                    src={String(form.avatarUrl)}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  String(form.fullName ?? details.fullName)[0]
                )}
                <label className="absolute inset-x-0 bottom-0 flex cursor-pointer justify-center bg-black/55 py-1.5 text-white">
                  <Camera size={16} />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingAvatar}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void changeAvatar(file);
                    }}
                  />
                </label>
              </div>
              <div>
                <h2 className="m-0 font-display text-xl">
                  {String(form.fullName || details.fullName)}
                </h2>
                <p className="m-0 text-xs text-ink-subtle">
                  Hồ sơ cá nhân{details.saved ? "" : " (chưa lưu lần nào)"}
                </p>
              </div>
              <p className="m-0 flex items-start gap-2 rounded-xl bg-[#f3f6f4] p-3 text-left text-xs text-ink-soft">
                <Info size={15} className="mt-0.5 shrink-0" />
                {linkedTrees.length
                  ? `Đang liên kết với hồ sơ trong ${linkedTrees.map(({ tree }) => tree.name).join(", ")}. Sửa ở đây sẽ cập nhật cả các hồ sơ đó. Gỡ liên kết thì hồ sơ ở đây vẫn còn.`
                  : "Chưa liên kết với hồ sơ nào trong gia phả. Khi bạn chấp nhận lời mời liên kết, thông tin ở đây sẽ ghi đè hồ sơ trong gia phả (bạn được báo trước các trường bị thay)."}
              </p>
            </section>
            <ProfileAssets
              target={{ type: "me" }}
              assets={assets.data?.assets ?? []}
              limits={assets.data?.limits}
              canUpload
              title="Ảnh và tài liệu của tôi"
              onChanged={() =>
                void Promise.all([
                  client.invalidateQueries({ queryKey: ["my-assets"] }),
                  client.invalidateQueries({ queryKey: ["person"] }),
                  client.invalidateQueries({ queryKey: ["archive"] }),
                  client.invalidateQueries({ queryKey: ["archive-summary"] }),
                ])
              }
              hint={
                assets.data?.visibleInTrees.length
                  ? `Mục mới mặc định ẩn. Bật Hiện thì thành viên của ${assets.data.visibleInTrees.map((tree) => tree.name).join(", ")} xem được trong kho lưu trữ và trong hồ sơ của bạn.`
                  : "Mục mới mặc định ẩn. Tư liệu đang hiện chỉ xuất hiện trong kho lưu trữ của gia phả mà bạn đã liên kết hồ sơ."
              }
            />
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
                      {!tree.canContributeArchive
                        ? " · Không tải vào kho lưu trữ"
                        : ""}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
            {profile.data.persons.map((linked) => (
              <LinkedPersonCard
                key={linked.person.id}
                linked={linked}
                trees={profile.data.trees}
              />
            ))}
          </aside>
          <div className="grid gap-5">
            {editing && (
              <p className="m-0 rounded-xl border border-border-default bg-[#eef6f0] p-3 text-sm">
                Bấm nút Ẩn/Hiện cạnh từng trường để chọn thông tin nào thành viên
                khác thấy được. Trưởng họ cũng không thấy các trường bạn ẩn.
              </p>
            )}
            <ProfileSections
              form={form}
              setForm={setForm}
              editing={editing}
              hiddenFields={
                Array.isArray(form.hiddenFields)
                  ? (form.hiddenFields as HideablePersonField[])
                  : []
              }
              onToggleHidden={(key) =>
                void toggleHiddenField(key, form, setForm, notice.confirm, anyPublic)
              }
            />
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
        Tên hiển thị và email của tài khoản đăng nhập. Email dùng để đăng nhập và
        nhận lời mời, không đổi được ở đây.
      </p>
    </section>
  );
}

/** Hồ sơ trong gia phả đang liên kết với tài khoản: xem trong gia phả, gỡ liên kết. */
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
  const linkedTrees = trees.filter(({ tree }) =>
    linked.treeIds.includes(tree.id),
  );
  const unlink = useMutation({
    mutationFn: (treeId: string) => unlinkMember(treeId, user!.id),
    onSuccess: () => {
      for (const key of ["my-profile", "my-assets", "trees", "tree-graph", "person", "archive"])
        client.invalidateQueries({ queryKey: [key] });
      notice.toast("Đã gỡ liên kết hồ sơ. Hồ sơ cá nhân của bạn vẫn còn.", "success");
    },
    onError: (error) => notice.alert("Không thể gỡ liên kết", errorText(error)),
  });
  return (
    <section className={`${surfaceCardClass} grid gap-3 p-5`}>
      <header>
        <p className="m-0 text-xs font-bold tracking-[0.13em] text-accent uppercase">
          Hồ sơ đã liên kết
        </p>
        <h2 className="m-0 font-display text-xl">{personLabel(person)}</h2>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
          {linkedTrees.map(({ tree }) => (
            <Link key={tree.id} to={`/trees/${tree.id}/persons/${person.id}`}>
              Xem trong {tree.name}
            </Link>
          ))}
        </div>
      </header>
      <div className="rounded-xl border border-[#d9a49d] bg-[#fff8f6] p-3 text-sm">
        <strong>Gỡ liên kết.</strong> Sau khi gỡ, người khác có quyền sẽ sửa được
        hồ sơ trong gia phả, tư liệu trên trang cá nhân của bạn không còn hiện ở
        gia phả đó. Hồ sơ cá nhân ở trang này vẫn giữ nguyên. Nếu đây là liên kết
        cuối cùng, dữ liệu các trường đang ẩn của hồ sơ trong gia phả sẽ bị xóa.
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
                    `Gỡ tài khoản của bạn khỏi hồ sơ ${personLabel(person)} trong ${tree.name}? Hồ sơ cá nhân của bạn vẫn còn.`,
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
