import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MyProfileResponse,
  PersonPrivacyField,
  ProfileLinkedPerson,
} from "@family-tree/shared-types";
import {
  ChevronRight,
  Edit3,
  Info,
  Link2,
  Mail,
  Network,
  Save,
  Unlink,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { getMyAssets, uploadProfileAvatar } from "../features/archive/api";
import { ProfileAssets } from "../features/archive/ProfileAssets";
import { CardHeader } from "../features/overview/CardHeader";
import {
  emptyProfileForm,
  ProfileSections,
  togglePrivateField,
  toProfileForm,
  toProfilePayload,
  type ProfileFormState,
} from "../features/person-profile/ProfileForm";
import {
  ProfileHeaderCard,
  profileColumnsClass,
} from "../features/person-profile/ProfileHeaderCard";
import {
  getMyInvitations,
  getMyProfile,
  roleLabel,
  saveMyProfile,
  unlinkMember,
} from "../features/sharing/api";
import { personLabel } from "../lib/person-label";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";
import {
  RuleWarningsDeclined,
  ruleErrorText,
  withRuleWarnings,
} from "../features/rules/rule-warnings";

const pageHeaderClass =
  "z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8";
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
  const [form, setForm] = useState<ProfileFormState>(emptyProfileForm);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  useEffect(() => {
    if (details && !editing) setForm(toProfileForm(details));
  }, [details, editing]);
  // Họ và tên trên trang cá nhân là tên của tài khoản: cập nhật tên ở thanh trên sau khi lưu.
  const { updateUser } = useAuth();
  const account = profile.data?.user;
  useEffect(() => {
    if (account) updateUser(account);
  }, [account, updateUser]);

  const linkedTrees = (profile.data?.trees ?? []).filter(({ person }) => person);

  const save = useMutation({
    mutationFn: () => {
      const payload = toProfilePayload(form);
      return withRuleWarnings(notice.confirm, (acceptWarnings) =>
        saveMyProfile({ ...payload, acceptWarnings }),
      );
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
    onError: (error) => {
      if (error instanceof RuleWarningsDeclined) return;
      notice.alert("Không thể lưu", ruleErrorText(error));
    },
  });

  const sectionProps = {
    form,
    setForm,
    editing,
    lockedEmail: true,
    privateFields: form.privateFields,
    onTogglePrivacy: (key: PersonPrivacyField) => togglePrivateField(key, setForm),
    confirm: notice.confirm,
  };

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
        <div className="grid gap-5">
          <div className={profileColumnsClass}>
            <aside className="grid content-start gap-5">
              <ProfileHeaderCard
                name={String(form.fullName || details.fullName)}
                avatarUrl={form.avatarUrl ? String(form.avatarUrl) : null}
                gender={form.gender || "OTHER"}
                deceased={form.isDeceased}
                subtitle={`Hồ sơ cá nhân${details.saved ? "" : " (chưa lưu lần nào)"}`}
                email={profile.data.user.email}
                onPickAvatar={(file) => void changeAvatar(file)}
                uploading={uploadingAvatar}
              >
                {linkedTrees.length > 0 && (
                  <p className="mt-2 mb-0 flex items-start gap-2 rounded-xl bg-neutral-50 p-3 text-left text-xs text-ink-soft">
                    <Info size={15} className="mt-0.5 shrink-0" />
                    {`Đang liên kết với hồ sơ trong ${linkedTrees.map(({ tree }) => tree.name).join(", ")}. Sửa ở đây sẽ cập nhật cả các hồ sơ đó. Gỡ liên kết thì hồ sơ ở đây vẫn còn.`}
                  </p>
                )}
              </ProfileHeaderCard>
              <section className={`${surfaceCardClass} p-5`}>
                <CardHeader Icon={Network} title="Gia phả" />
                {!profile.data.trees.length && (
                  <p className="m-0 text-sm text-ink-subtle">
                    Bạn chưa tham gia gia phả nào.
                  </p>
                )}
                <div className="grid gap-1.5">
                  {profile.data.trees.map(({ tree, person }) => (
                    <Link
                      key={tree.id}
                      to={`/trees/${tree.id}/overview`}
                      className="flex min-w-0 items-center gap-2 rounded-lg bg-neutral-100 p-2.5 text-ink-strong no-underline transition-colors hover:bg-neutral-250"
                    >
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-sm">{tree.name}</strong>
                        <small className="block truncate text-xs text-ink-subtle">
                          {roleLabel[tree.myRole]}
                          {person ? ` · Hồ sơ: ${personLabel(person)}` : ""}
                          {tree.canCreateEvent && tree.myRole !== "OWNER"
                            ? " · Được tạo sự kiện"
                            : ""}
                          {tree.canExport && tree.myRole !== "OWNER" ? " · Được xuất dữ liệu" : ""}
                          {!tree.canContributeArchive
                            ? " · Không tải vào kho lưu trữ"
                            : ""}
                        </small>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-neutral-700" />
                    </Link>
                  ))}
                </div>
              </section>
              <ProfileSections {...sectionProps} only={["contact"]} narrow />
              {(invitations.data?.invitations.length ?? 0) > 0 && (
                <section className={`${surfaceCardClass} p-5`}>
                  <CardHeader Icon={Mail} title="Lời mời đang chờ" />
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
              {profile.data.persons.map((linked) => (
                <LinkedPersonCard
                  key={linked.person.id}
                  linked={linked}
                  trees={profile.data.trees}
                />
              ))}
            </aside>
            <div className="flex flex-col gap-5">
              <ProfileSections {...sectionProps} only={["basic", "death", "story"]} stretch />
            </div>
          </div>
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
          />
        </div>
      )}
    </main>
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
        <CardHeader
          Icon={Link2}
          title={personLabel(person)}
          subtitle="Hồ sơ đã liên kết"
          className="mb-1"
        />
        <div className="flex flex-wrap gap-x-3 gap-y-1 pl-12 text-sm">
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
        cuối cùng, dữ liệu các trường Riêng tư của hồ sơ trong gia phả sẽ bị xóa.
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
