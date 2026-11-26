import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  TreeOverview,
  TreeProfileUpdateInput,
} from "@family-tree/shared-types";
import {
  ArrowRight,
  CalendarDays,
  Camera,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Flame,
  MapPin,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { categoryLabel, categoryTone } from "../features/events/constants";
import { useKinshipTerms } from "../features/kinship/useKinship";
import { downloadBookFile } from "../features/book/api";
import { deleteTree } from "../features/family-tree/api";
import {
  getTreeOverview,
  updateTreeProfile,
  uploadTreeCover,
} from "../features/overview/api";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
  formTextareaClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const hintClass = "m-0 text-sm text-ink-subtle";
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const dateTimeFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

type ProfileForm = {
  name: string;
  originPlace: string;
  description: string;
  originStory: string;
  clanRules: string;
};

const toForm = (overview: TreeOverview): ProfileForm => ({
  name: overview.profile.name,
  originPlace: overview.profile.originPlace ?? "",
  description: overview.profile.description ?? "",
  originStory: overview.profile.originStory ?? "",
  clanRules: overview.profile.clanRules ?? "",
});

/** Các mục chữ của thông tin chung; cũng là nội dung in vào cuốn gia phả. */
const textSections: Array<{
  key: "description" | "originStory" | "clanRules";
  title: string;
  hint: string;
}> = [
  {
    key: "description",
    title: "Giới thiệu",
    hint: "In thành lời giới thiệu ở đầu cuốn gia phả.",
  },
  {
    key: "originStory",
    title: "Nguồn gốc dòng họ",
    hint: "Tổ tiên từ đâu đến, lập nghiệp ở đâu, các mốc chính của dòng họ.",
  },
  {
    key: "clanRules",
    title: "Quy ước của dòng họ",
    hint: "Ngày họp họ, việc giỗ chạp, trách nhiệm của con cháu…",
  },
];

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border-default bg-surface-soft px-4 py-3">
      <p className="m-0 text-xs font-bold tracking-wider text-ink-subtle uppercase">
        {label}
      </p>
      <p className="m-0 mt-1 font-display text-2xl font-semibold text-ink">
        {value}
      </p>
      {note && <p className="m-0 mt-0.5 text-xs text-ink-subtle">{note}</p>}
    </div>
  );
}

/** Tiêu đề thẻ. Thẻ có trang chi tiết thì kèm "Xem thêm →". */
function CardHeader({ title, to }: { title: string; to?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="m-0 font-display text-xl">{title}</h2>
      {to && (
        <Link
          to={to}
          className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-accent-deep no-underline hover:text-[#70470d]"
        >
          Xem thêm <ArrowRight size={15} />
        </Link>
      )}
    </div>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="grid gap-2 text-sm leading-6 text-ink-soft">
      {text
        .split(/\n\s*\n/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .map((paragraph, index) => (
          <p key={index} className="m-0 whitespace-pre-line">
            {paragraph}
          </p>
        ))}
    </div>
  );
}

const daysLeftLabel = (days: number) =>
  days === 0 ? "Hôm nay" : days === 1 ? "Ngày mai" : `Còn ${days} ngày`;

export function TreeOverviewPage() {
  const { treeId = "" } = useParams();
  const client = useQueryClient();
  const notice = useNotifications();
  const navigate = useNavigate();
  const [form, setForm] = useState<ProfileForm | null>(null);
  const terms = useKinshipTerms();
  const overview = useQuery({
    queryKey: ["tree-overview", treeId],
    queryFn: () => getTreeOverview(treeId),
    enabled: Boolean(treeId),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["tree-overview", treeId] });
    client.invalidateQueries({ queryKey: ["trees"] });
    client.invalidateQueries({ queryKey: ["book", treeId] });
  };
  const save = useMutation({
    mutationFn: (body: TreeProfileUpdateInput) =>
      updateTreeProfile(treeId, body),
    onSuccess: () => {
      refresh();
      setForm(null);
      notice.toast("Đã lưu thông tin gia phả", "success");
    },
    onError: (error) =>
      notice.alert("Không thể lưu thông tin", errorMessage(error)),
  });
  const cover = useMutation({
    mutationFn: async (file: File | null) => {
      if (!file)
        return updateTreeProfile(treeId, {
          coverUrl: null,
          coverPublicId: null,
        });
      if (!file.type.startsWith("image/"))
        throw new Error("Hãy chọn một tệp hình ảnh");
      const uploaded = await uploadTreeCover(treeId, file);
      return updateTreeProfile(treeId, {
        coverUrl: uploaded.secure_url,
        coverPublicId: uploaded.public_id,
      });
    },
    onSuccess: () => {
      refresh();
      notice.toast("Đã cập nhật ảnh đại diện", "success");
    },
    onError: (error) =>
      notice.alert("Không thể cập nhật ảnh", errorMessage(error)),
  });

  const download = useMutation({
    mutationFn: (file: { id: string; name: string }) => downloadBookFile(treeId, file),
    onError: (error) => notice.alert("Không tải được bản gia phả", errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: () => deleteTree(treeId),
    onSuccess: () => {
      client.removeQueries({ queryKey: ["tree-overview", treeId] });
      client.invalidateQueries({ queryKey: ["trees"] });
      notice.toast("Đã xóa gia phả", "success");
      navigate("/", { replace: true });
    },
    onError: (error) => notice.alert("Không thể xóa gia phả", errorMessage(error)),
  });

  if (overview.isLoading)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page text-ink-muted">
        Đang tải thông tin gia phả…
      </main>
    );
  if (overview.isError || !overview.data)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page p-6 text-ink">
        <section
          className={`${surfaceCardClass} grid max-w-md gap-3 p-6 text-center`}
        >
          <h1 className="m-0 font-display text-xl">Không thể mở gia phả</h1>
          <p className={hintClass}>
            Gia phả không tồn tại hoặc bạn không có quyền xem.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => overview.refetch()}
            >
              Thử lại
            </button>
            <Link
              to="/"
              className={`${compactSecondaryButtonClass} no-underline`}
            >
              Về danh sách
            </Link>
          </div>
        </section>
      </main>
    );

  const data = overview.data;
  const { profile, stats } = data;
  const canEdit = data.myRole === "OWNER";
  const editing = form !== null;
  const maxGeneration = Math.max(1, ...stats.generations.map((g) => g.count));
  const submit = () => {
    if (!form) return;
    if (!form.name.trim()) {
      notice.alert("Thiếu tên gia phả", "Tên gia phả không được để trống.");
      return;
    }
    save.mutate({
      name: form.name.trim(),
      originPlace: form.originPlace,
      description: form.description,
      originStory: form.originStory,
      clanRules: form.clanRules,
    });
  };

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <div className="mx-auto w-full">
        <PageBreadcrumbBar
          items={[
            { label: profile.name, to: `/trees/${treeId}/overview` },
            { label: "Tổng quan" },
          ]}
          headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-5 md:-mx-8"
        >
          {canEdit && (
            <div className="flex w-full flex-wrap items-center gap-2 min-[801px]:w-auto">
              {editing ? (
                <>
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    disabled={save.isPending}
                    onClick={() => setForm(null)}
                  >
                    <X size={16} /> Hủy
                  </button>
                  <button
                    type="button"
                    className={compactPrimaryButtonClass}
                    disabled={save.isPending}
                    onClick={submit}
                  >
                    <Save size={16} />
                    {save.isPending ? "Đang lưu…" : "Lưu thay đổi"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  onClick={() => setForm(toForm(data))}
                >
                  <Edit3 size={16} /> Chỉnh sửa
                </button>
              )}
            </div>
          )}
        </PageBreadcrumbBar>
        <PageHeading title="Tổng quan gia phả" className="mb-5" />
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,0.95fr)_minmax(0,1.65fr)]">
          <aside className="grid gap-5">
            <section className={`${surfaceCardClass} overflow-hidden`}>
              <div className="relative aspect-[16/10] bg-[radial-gradient(circle_at_30%_20%,#476f61,#1b352f)]">
                {profile.coverUrl ? (
                  <img
                    src={profile.coverUrl}
                    alt={`Ảnh đại diện của ${profile.name}`}
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="grid size-full place-items-center font-display text-5xl font-semibold text-accent">
                    {profile.name[0]}
                  </span>
                )}
                {canEdit && (
                  <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-black/55 py-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 px-2 text-sm font-bold text-white">
                      <Camera size={16} />
                      {cover.isPending
                        ? "Đang tải…"
                        : profile.coverUrl
                          ? "Đổi ảnh"
                          : "Thêm ảnh đại diện"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={cover.isPending}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) cover.mutate(file);
                        }}
                      />
                    </label>
                    {profile.coverUrl && (
                      <button
                        type="button"
                        className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent px-2 text-sm font-bold text-white disabled:opacity-55"
                        disabled={cover.isPending}
                        onClick={async () => {
                          if (
                            await notice.confirm(
                              "Bỏ ảnh đại diện",
                              "Ảnh đại diện của gia phả sẽ bị xóa.",
                            )
                          )
                            cover.mutate(null);
                        }}
                      >
                        <Trash2 size={15} /> Bỏ ảnh
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="grid gap-3 p-5">
                {editing ? (
                  <>
                    <label className={formLabelClass}>
                      Tên gia phả
                      <input
                        className={formInputClass}
                        maxLength={200}
                        value={form.name}
                        onChange={(event) =>
                          setForm({ ...form, name: event.target.value })
                        }
                      />
                    </label>
                    <label className={formLabelClass}>
                      Quê gốc
                      <input
                        className={formInputClass}
                        maxLength={500}
                        value={form.originPlace}
                        placeholder="Ví dụ: Làng An Phú, Nam Định"
                        onChange={(event) =>
                          setForm({ ...form, originPlace: event.target.value })
                        }
                      />
                    </label>
                  </>
                ) : (
                  <div>
                    <h2 className="m-0 font-display text-2xl">
                      {profile.name}
                    </h2>
                    <p className="mt-1.5 mb-0 flex items-center gap-1.5 text-sm text-ink-muted">
                      <MapPin size={15} className="shrink-0" />
                      {profile.originPlace ?? "Chưa cập nhật quê gốc"}
                    </p>
                  </div>
                )}
                <dl className="m-0 grid gap-2 border-t border-[#e4ebe7] pt-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-subtle">Tổ tiên đời đầu</dt>
                    <dd className="m-0 text-right font-semibold">
                      {data.founder ? (
                        <Link
                          to={`/trees/${treeId}/persons/${data.founder.personId}`}
                          className="text-ink-strong no-underline hover:text-accent-deep"
                        >
                          {data.founder.name}
                        </Link>
                      ) : (
                        "Chưa có"
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-subtle">Người tạo</dt>
                    <dd className="m-0 text-right">{profile.createdBy.name}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-subtle">Cập nhật lần cuối</dt>
                    <dd className="m-0 text-right">
                      {dateFormat.format(new Date(profile.updatedAt))}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            <section className={`${surfaceCardClass} p-5`}>
              <CardHeader title="Thống kê" to={`/trees/${treeId}/members`} />
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Thành viên" value={stats.personCount} />
                <Stat label="Số đời" value={stats.generations.length} />
                <Stat
                  label="Nam / Nữ"
                  value={`${stats.maleCount} / ${stats.femaleCount}`}
                  note={
                    stats.otherGenderCount
                      ? `${stats.otherGenderCount} người chưa rõ`
                      : undefined
                  }
                />
                <Stat
                  label="Còn sống / Đã mất"
                  value={`${stats.livingCount} / ${stats.deceasedCount}`}
                />
                <Stat
                  label={`Cặp ${terms.typeLabel("SPOUSE").toLocaleLowerCase("vi")}`}
                  value={stats.coupleCount}
                />
                <Stat
                  label="Tuổi thọ trung bình"
                  value={
                    stats.averageLifespan
                      ? `${stats.averageLifespan.years} tuổi`
                      : "—"
                  }
                  note={
                    stats.averageLifespan
                      ? `Tính trên ${stats.averageLifespan.basedOn} người đã mất`
                      : "Chưa đủ năm sinh, năm mất"
                  }
                />
              </div>
              {stats.generations.length > 0 && (
                <div className="mt-5">
                  <h3 className="mt-0 mb-3 text-sm font-bold text-ink-label">
                    Thành viên theo đời
                  </h3>
                  <ol className="m-0 grid list-none gap-2 p-0">
                    {stats.generations.map((row) => (
                      <li
                        key={row.generation}
                        className="grid grid-cols-[4.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm"
                      >
                        <span className="text-ink-subtle">
                          Đời {row.generation}
                        </span>
                        <span className="h-2.5 overflow-hidden rounded-pill bg-surface-raised">
                          <span
                            className="block h-full rounded-pill bg-focus"
                            style={{
                              width: `${(row.count / maxGeneration) * 100}%`,
                            }}
                          />
                        </span>
                        <strong className="text-right">{row.count}</strong>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              <p className={`${hintClass} mt-4`}>
                {stats.accountCount} tài khoản đang xem gia phả này.
              </p>
            </section>
          </aside>

          <div className="grid gap-5">
            <section className={`${surfaceCardClass} grid gap-5 p-5`}>
              <div>
                <h2 className="m-0 font-display text-xl">Thông tin chung</h2>
              </div>
              {textSections.map((section) => (
                <div key={section.key} className="grid gap-2">
                  {editing ? (
                    <label className={formLabelClass}>
                      {section.title}
                      <textarea
                        rows={5}
                        maxLength={6000}
                        className={formTextareaClass}
                        value={form[section.key]}
                        placeholder={section.hint}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            [section.key]: event.target.value,
                          })
                        }
                      />
                    </label>
                  ) : (
                    <>
                      <h3 className="m-0 text-sm font-bold text-ink-label">
                        {section.title}
                      </h3>
                      {profile[section.key]?.trim() ? (
                        <Paragraphs text={profile[section.key]!} />
                      ) : (
                        <p className={hintClass}>
                          Chưa có thông tin.
                          {canEdit ? " Bấm Chỉnh sửa để bổ sung." : ""}
                        </p>
                      )}
                    </>
                  )}
                </div>
              ))}
            </section>

            <div className="grid items-start gap-5 xl:grid-cols-2">
              <section className={`${surfaceCardClass} p-5`}>
                <CardHeader title="Ngày giỗ sắp tới" />
                {data.upcomingAnniversaries.length ? (
                  <ul className="m-0 grid list-none gap-2 p-0">
                    {data.upcomingAnniversaries.map((item) => (
                      <li key={item.personId}>
                        <Link
                          to={`/trees/${treeId}/persons/${item.personId}`}
                          className="flex items-center gap-3 rounded-lg bg-[#f0f5f2] p-2.5 text-ink-strong no-underline transition-colors hover:bg-[#e3ece7]"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#efe1dc] text-[#8b665e]">
                            <Flame size={16} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate text-sm">
                              {item.name}
                            </strong>
                            <small className="block text-xs text-ink-subtle">
                              {item.lunarDay}/{item.lunarMonth} âm lịch ·{" "}
                              {dateFormat.format(
                                new Date(`${item.date}T00:00:00`),
                              )}
                            </small>
                          </span>
                          <span className="shrink-0 text-xs font-bold text-accent-deep">
                            {daysLeftLabel(item.daysLeft)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={hintClass}>
                    Không có ngày giỗ nào trong 60 ngày tới.
                  </p>
                )}
              </section>

              <section className={`${surfaceCardClass} p-5`}>
                <CardHeader title="Sự kiện sắp tới" to={`/trees/${treeId}/timeline`} />
                {data.upcomingEvents.length ? (
                  <ul className="m-0 grid list-none gap-2 p-0">
                    {data.upcomingEvents.map((event) => (
                      <li key={event.id}>
                        <Link
                          to={`/trees/${treeId}/events/${event.id}`}
                          className="flex items-center gap-3 rounded-lg border-l-[3px] bg-[#f0f5f2] p-2.5 text-ink-strong no-underline transition-colors hover:bg-[#e3ece7]"
                          style={{
                            borderLeftColor: categoryTone[event.category],
                          }}
                        >
                          <CalendarDays
                            size={17}
                            className="shrink-0 text-ink-muted"
                          />
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate text-sm">
                              {event.title}
                            </strong>
                            <small className="block truncate text-xs text-ink-subtle">
                              {categoryLabel[event.category]} ·{" "}
                              {dateTimeFormat.format(new Date(event.startAt))}
                              {event.location ? ` · ${event.location}` : ""}
                            </small>
                          </span>
                          <ChevronRight
                            size={15}
                            className="shrink-0 text-[#82938b]"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={hintClass}>Chưa có sự kiện nào sắp diễn ra.</p>
                )}
              </section>
            </div>

            <section className={`${surfaceCardClass} p-5`}>
              <CardHeader title="Cuốn gia phả" to={`/trees/${treeId}/book`} />
              {data.latestBook ? (
                <div className="flex items-center gap-3 rounded-lg bg-[#f0f5f2] p-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e6efe9] text-accent-deep">
                    <FileText size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{data.latestBook.name}</strong>
                    <small className="block text-xs text-ink-subtle">
                      Bản mới nhất · {dateTimeFormat.format(new Date(data.latestBook.createdAt))}
                    </small>
                  </span>
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    disabled={download.isPending}
                    onClick={() => download.mutate(data.latestBook!)}
                  >
                    <Download size={15} />
                    {download.isPending ? "Đang tải…" : "Tải về"}
                  </button>
                </div>
              ) : (
                <p className={hintClass}>Chưa có bản gia phả nào được tạo.</p>
              )}
            </section>

            {canEdit && (
              <section className="rounded-card border border-[#e3b9b2] bg-[#fffaf9] p-5">
                <h2 className="mt-0 mb-1 font-display text-lg text-[#8d3d32]">Xóa gia phả</h2>
                <p className={`${hintClass} mb-3`}>
                  Xóa gia phả cùng toàn bộ quan hệ, sự kiện, các bản gia phả đã xuất và những thành viên
                  chỉ thuộc gia phả này. Không thể hoàn tác.
                </p>
                <button
                  type="button"
                  className={compactDangerButtonClass}
                  disabled={remove.isPending}
                  onClick={async () => {
                    if (
                      await notice.confirm(
                        "Xóa gia phả",
                        `Xóa “${profile.name}”, toàn bộ quan hệ và ${stats.personCount} thành viên chỉ thuộc gia phả này? Hành động này không thể hoàn tác.`,
                      )
                    )
                      remove.mutate();
                  }}
                >
                  <Trash2 size={15} /> {remove.isPending ? "Đang xóa…" : "Xóa gia phả"}
                </button>
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
