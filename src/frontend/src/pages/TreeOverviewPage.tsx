import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isTreeSuspended } from "../lib/api/client";
import type {
  GeoPoint,
  TreeOverview,
  TreeProfileUpdateInput,
} from "@family-tree/shared-types";
import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  Camera,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  Crown,
  Download,
  Edit3,
  FileText,
  Flame,
  ImagePlus,
  Map as MapIcon,
  MapPin,
  Save,
  ScrollText,
  Sigma,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { FamilyTreeArt } from "../components/FamilyTreeArt";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import {
  categoryIcon,
  categoryLabel,
  categoryTone,
} from "../features/events/constants";
import { useKinshipTerms } from "../features/kinship/useKinship";
import { downloadBookFile } from "../features/book/api";
import { deleteTree } from "../features/family-tree/api";
import {
  getTreeOverview,
  updateTreeProfile,
  uploadTreeCover,
} from "../features/overview/api";
import { LocationMap } from "../features/location/LocationMap";
import { LocationPicker } from "../features/location/LocationPicker";
import { MapLink } from "../features/location/MapLink";
import { CardHeader } from "../features/overview/CardHeader";
import { AiAssistButton } from "../features/ai-assist/AiAssistButton";
import { LatestAssets } from "../features/overview/LatestAssets";
import { StatsCharts, StatsTiles } from "../features/overview/StatsCharts";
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
const listItemClass =
  "flex items-center gap-3 rounded-lg bg-neutral-50 p-2.5 text-ink-strong no-underline transition-colors hover:bg-neutral-200";
/** Nút nổi trên ảnh đại diện: nền trắng mờ để đọc được trên mọi ảnh. */
const coverButtonBaseClass =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold shadow-[0_2px_8px_rgba(16,34,30,0.18)] backdrop-blur-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60";
const coverButtonClass = `${coverButtonBaseClass} border-white/50 bg-white/55 text-ink hover:bg-white/80`;
/** Nút xóa ảnh: cùng khung với nút đổi ảnh nhưng tông đỏ. */
const coverDangerButtonClass = `${coverButtonBaseClass} border-white/30 bg-[#b91c1c]/65 text-white hover:not-disabled:bg-[#b91c1c]/85`;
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
const dayFormat = new Intl.DateTimeFormat("vi-VN", { day: "2-digit" });
/** "Th 12": ngắn để vừa ô ngày (Intl cho "Tháng 12", quá dài). */
const monthLabel = (date: Date) => `Th ${date.getMonth() + 1}`;

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

type ProfileForm = {
  name: string;
  originPlace: string;
  location: GeoPoint | null;
  description: string;
  originStory: string;
  clanRules: string;
};

const toForm = (overview: TreeOverview): ProfileForm => ({
  name: overview.profile.name,
  originPlace: overview.profile.originPlace ?? "",
  location: overview.profile.location,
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
    title: "Quy ước dòng họ",
    hint: "Ngày họp họ, việc giỗ chạp, trách nhiệm của con cháu…",
  },
];

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="grid gap-2 text-sm leading-6 text-ink">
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

/** Đoạn văn dài thì chỉ hiện vài dòng đầu, bấm "Xem thêm" để mở hết. */
function ClampedParagraphs({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setOverflowing(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);
  return (
    <div className="grid justify-items-start gap-1">
      <div ref={ref} className={expanded ? "" : "max-h-[4.5rem] overflow-hidden"}>
        <Paragraphs text={text} />
      </div>
      {(overflowing || expanded) && (
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-bold text-accent-deep"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Thu gọn" : "Xem thêm"}
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      )}
    </div>
  );
}

/** Thẻ danh sách trống: biểu tượng mờ và một dòng chữ. */
function EmptyList({ Icon, children }: { Icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border-default px-4 py-7 text-center">
      <Icon size={24} className="text-neutral-600" />
      <p className={hintClass}>{children}</p>
    </div>
  );
}

/** Ô ngày kiểu tờ lịch: ngày to, tháng nhỏ. */
function DateBadge({ date, tone }: { date: Date; tone: string }) {
  return (
    <span
      className="grid w-11 shrink-0 justify-items-center overflow-hidden rounded-lg border bg-white leading-none"
      style={{ borderColor: `${tone}40` }}
    >
      <span
        className="w-full py-0.5 text-center text-[0.62rem] font-bold text-white"
        style={{ background: tone }}
      >
        {monthLabel(date)}
      </span>
      <span className="py-1 font-display text-base font-semibold text-ink">
        {dayFormat.format(date)}
      </span>
    </span>
  );
}

function MetaRow({
  Icon,
  label,
  children,
}: {
  Icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon size={15} className="shrink-0 text-ink-subtle" />
      <dt className="text-ink-subtle">{label}</dt>
      <dd className="m-0 ml-auto min-w-0 truncate text-right font-semibold text-ink-strong">
        {children}
      </dd>
    </div>
  );
}

const daysLeftLabel = (days: number) =>
  days === 0 ? "Hôm nay" : days === 1 ? "Ngày mai" : `Còn ${days} ngày`;

/** Ảnh mặc định khi gia phả chưa có ảnh đại diện: nền kem, hình cây gia phả và chữ cái đầu. */
function DefaultCover({ name }: { name: string }) {
  const initial = (name.replace(/^(gia phả|họ)\s+/i, "")[0] ?? "?").toUpperCase();
  return (
    <span className="relative grid size-full place-items-center overflow-hidden bg-[linear-gradient(135deg,#f7f0e2_0%,#eef3ee_55%,#e3ede8_100%)]">
      {/* Hạ hình cây xuống để nút tổ tiên nằm sau vòng chữ cái, các nhánh tỏa ra xung quanh. */}
      <FamilyTreeArt className="absolute inset-x-0 bottom-[-22%] mx-auto w-[92%] opacity-60" />
      <span className="relative grid size-20 place-items-center rounded-full bg-white/85 font-display text-4xl font-semibold text-accent-deep shadow-[0_6px_20px_rgba(160,110,43,0.18)]">
        {initial}
      </span>
    </span>
  );
}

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
    onSuccess: async (saved) => {
      // Ghi ngay dữ liệu vừa lưu (tên, quê gốc, vị trí) vào trang rồi mới tải lại, để khi thoát
      // chế độ sửa bản đồ hiện đúng vị trí mới chứ không nháy về vị trí cũ.
      client.setQueryData<TreeOverview>(["tree-overview", treeId], (current) =>
        current
          ? {
              ...current,
              profile: {
                ...current.profile,
                name: saved.name,
                originPlace: saved.originPlace,
                location: saved.location,
              },
            }
          : current,
      );
      setForm(null);
      notice.toast("Đã lưu thông tin gia phả", "success");
      refresh();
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
          <h1 className="m-0 font-display text-xl">
            {isTreeSuspended(overview.error) ? "Gia phả đang bị tạm khóa" : "Không thể mở gia phả"}
          </h1>
          <p className={hintClass}>
            {isTreeSuspended(overview.error)
              ? "Quản trị viên đang tạm khóa gia phả này. Trưởng họ đã nhận email kèm lý do."
              : "Gia phả không tồn tại hoặc bạn không có quyền xem."}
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
  const submit = () => {
    if (!form) return;
    if (!form.name.trim()) {
      notice.alert("Thiếu tên gia phả", "Tên gia phả không được để trống.");
      return;
    }
    save.mutate({
      name: form.name.trim(),
      originPlace: form.originPlace,
      location: form.location,
      description: form.description,
      originStory: form.originStory,
      clanRules: form.clanRules,
    });
  };
  const coverInput = (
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
  );

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <div className="mx-auto w-full">
        <PageBreadcrumbBar
          items={[
            { label: profile.name, to: `/trees/${treeId}/overview` },
            { label: "Tổng quan" },
          ]}
          headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8"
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
        <div className="grid gap-5">
          {/* Hàng 1, bốn thẻ chính: hồ sơ và vị trí dòng họ | thông tin chung và số liệu. */}
          <div className="grid gap-5 lg:grid-cols-[minmax(300px,0.95fr)_minmax(0,1.65fr)]">
            {/* min-w-0, grid-cols-1: chữ dài không xuống dòng (dòng phụ cắt "…") không kéo cột rộng ra. */}
            <div className="grid min-w-0 grid-cols-1 content-start gap-5">
              <section className={`${surfaceCardClass} overflow-hidden`}>
                <div className="relative aspect-[16/10] bg-neutral-150">
                  {profile.coverUrl ? (
                    <img
                      src={profile.coverUrl}
                      alt={`Ảnh đại diện của ${profile.name}`}
                      className="size-full object-cover"
                    />
                  ) : (
                    <DefaultCover name={profile.name} />
                  )}
                  {canEdit && (
                    <div className="absolute right-3 bottom-3 flex gap-2">
                      <label
                        className={`${coverButtonClass} ${cover.isPending ? "pointer-events-none opacity-60" : ""}`}
                      >
                        {profile.coverUrl ? <Camera size={16} /> : <ImagePlus size={16} />}
                        {cover.isPending
                          ? "Đang tải…"
                          : profile.coverUrl
                            ? "Đổi ảnh"
                            : "Thêm ảnh"}
                        {coverInput}
                      </label>
                      {profile.coverUrl && (
                        <button
                          type="button"
                          className={coverDangerButtonClass}
                          disabled={cover.isPending}
                          title="Xóa ảnh đại diện"
                          onClick={async () => {
                            if (
                              await notice.confirm(
                                "Xóa ảnh đại diện?",
                                "Gia phả sẽ quay về ảnh mặc định. Bạn có thể thêm ảnh khác bất cứ lúc nào.",
                              )
                            )
                              cover.mutate(null);
                          }}
                        >
                          <Trash2 size={16} /> Xóa
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="grid gap-4 p-5">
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
                      <h2 className="m-0 font-display text-2xl leading-tight font-semibold">
                        {profile.name}
                      </h2>
                      <p className="mt-2 mb-0 flex items-center gap-1.5 text-sm text-ink-muted">
                        <MapPin size={15} className="shrink-0 text-accent-deep" />
                        {profile.originPlace ?? "Chưa cập nhật quê gốc"}
                      </p>
                    </div>
                  )}
                  <dl className="m-0 grid gap-2.5 border-t border-neutral-250 pt-4 text-sm">
                    <MetaRow Icon={Crown} label="Tổ tiên đời đầu">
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
                    </MetaRow>
                    <MetaRow Icon={UserRound} label="Người tạo">
                      {profile.createdBy.name}
                    </MetaRow>
                    <MetaRow Icon={Clock3} label="Cập nhật lần cuối">
                      {dateFormat.format(new Date(profile.updatedAt))}
                    </MetaRow>
                  </dl>
                </div>
              </section>

              <section className={`${surfaceCardClass} p-5`}>
                <CardHeader
                  Icon={MapIcon}
                  title="Vị trí dòng họ"
                  subtitle={
                    editing
                      ? "Tìm địa chỉ hoặc bấm vào bản đồ để ghim"
                      : (profile.originPlace ?? undefined)
                  }
                />
                {editing ? (
                  <LocationPicker
                    value={form.location}
                    onChange={(location) =>
                      setForm((current) => (current ? { ...current, location } : current))
                    }
                    initialQuery={form.originPlace}
                    onAddressSuggest={(address) =>
                      // Quê gốc luôn theo ghim trên bản đồ; vẫn sửa tay được trước khi lưu.
                      setForm((current) =>
                        current ? { ...current, originPlace: address.slice(0, 500) } : current,
                      )
                    }
                  />
                ) : profile.location ? (
                  <div className="grid gap-2.5">
                    <LocationMap
                      key={`${profile.location.latitude},${profile.location.longitude}`}
                      point={profile.location}
                      className="h-56"
                    />
                    <MapLink point={profile.location} directions />
                  </div>
                ) : (
                  <EmptyList Icon={MapPin}>
                    Chưa ghim vị trí dòng họ trên bản đồ.
                    {canEdit ? " Bấm Chỉnh sửa để chọn vị trí." : ""}
                  </EmptyList>
                )}
              </section>
            </div>

            {/* Cột phải: thông tin chung (gọn, đoạn dài thì thu lại) và các số liệu chính. */}
            <div className="grid min-w-0 grid-cols-1 content-start gap-5">
              <section className={`${surfaceCardClass} grid content-start gap-4 p-5`}>
                <CardHeader
                  Icon={ScrollText}
                  title="Thông tin chung"
                  className=""
                />
                {textSections.map((section, index) => (
                  <div
                    key={section.key}
                    className={`grid ${editing ? "gap-1.5" : "gap-2"} ${!editing && index > 0 ? "border-t border-border-default pt-4" : ""}`}
                  >
                    {editing ? (
                      <label className={formLabelClass}>
                        <span className="flex items-center justify-between gap-2">
                          {section.title}
                          {section.key !== "clanRules" && (
                            <AiAssistButton
                              field={section.key === "description" ? "treeDescription" : "originStory"}
                              value={form[section.key]}
                              onApply={(text) =>
                                setForm((current) =>
                                  current ? { ...current, [section.key]: text.slice(0, 6000) } : current,
                                )
                              }
                              context={{ treeName: form.name, originPlace: form.originPlace }}
                              tree={{ treeId }}
                            />
                          )}
                        </span>
                        <textarea
                          rows={4}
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
                        <h3 className="m-0 text-xs font-bold tracking-wide text-ink-subtle uppercase">
                          {section.title}
                        </h3>
                        {profile[section.key]?.trim() ? (
                          <ClampedParagraphs text={profile[section.key]!} />
                        ) : (
                          <p className={`${hintClass} italic`}>
                            Chưa có thông tin.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </section>

              <section className={`${surfaceCardClass} p-5`}>
                <CardHeader
                  Icon={Sigma}
                  title="Số liệu"
                />
                <StatsTiles
                  stats={stats}
                  spouseLabel={terms.typeLabel("SPOUSE").toLocaleLowerCase("vi")}
                />
              </section>
            </div>
          </div>

          {/* Hàng 2: các biểu đồ thống kê, chiếm cả bề ngang. */}
          {stats.personCount > 0 && (
            <section className={`${surfaceCardClass} p-5`}>
              <CardHeader
                Icon={ChartColumn}
                title="Biểu đồ thống kê"
              />
              <StatsCharts stats={stats} treeId={treeId} />
            </section>
          )}

          {/* Hàng 3: ngày giỗ | sự kiện. */}
          <div className="grid gap-5 xl:grid-cols-2">
            <section className={`${surfaceCardClass} h-full p-5`}>
              <CardHeader
                Icon={Flame}
                title="Ngày giỗ sắp tới"
              />
              {data.upcomingAnniversaries.length ? (
                <ul className="m-0 grid list-none gap-2 p-0">
                  {data.upcomingAnniversaries.map((item) => {
                    const date = new Date(`${item.date}T00:00:00`);
                    return (
                      <li key={item.personId}>
                        <Link
                          to={`/trees/${treeId}/persons/${item.personId}`}
                          className={listItemClass}
                        >
                          <DateBadge date={date} tone="#9b5a52" />
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate text-sm">
                              {item.name}
                            </strong>
                            <small className="block text-xs text-ink-subtle">
                              {item.lunarDay}/{item.lunarMonth} âm lịch ·{" "}
                              {dateFormat.format(date)}
                            </small>
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${item.daysLeft <= 1 ? "bg-[#9b5a52] text-white" : "bg-[#f6e6e4] text-[#8b4c44]"}`}
                          >
                            {daysLeftLabel(item.daysLeft)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyList Icon={Flame}>Không có ngày giỗ nào sắp tới.</EmptyList>
              )}
            </section>

            <section className={`${surfaceCardClass} h-full p-5`}>
              <CardHeader
                Icon={CalendarDays}
                title="Sự kiện sắp tới"
                to={`/trees/${treeId}/timeline`}
              />
              {data.upcomingEvents.length ? (
                <ul className="m-0 grid list-none gap-2 p-0">
                  {data.upcomingEvents.map((event) => {
                    const tone = categoryTone[event.category];
                    const Icon = categoryIcon[event.category];
                    return (
                      <li key={event.id}>
                        <Link
                          to={`/trees/${treeId}/events/${event.id}`}
                          className={listItemClass}
                        >
                          <DateBadge date={new Date(event.startAt)} tone={tone} />
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate text-sm">
                              {event.title}
                            </strong>
                            <small className="flex min-w-0 items-center gap-1 text-xs text-ink-subtle">
                              <Icon size={12} className="shrink-0" style={{ color: tone }} />
                              <span className="truncate">
                                {categoryLabel[event.category]} ·{" "}
                                {dateTimeFormat.format(new Date(event.startAt))}
                                {event.location ? ` · ${event.location}` : ""}
                              </span>
                            </small>
                          </span>
                          <ChevronRight
                            size={15}
                            className="shrink-0 text-neutral-700"
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyList Icon={CalendarClock}>Không có sự kiện nào sắp diễn ra.</EmptyList>
              )}
            </section>
          </div>

          {/* Hàng 4: tư liệu mới nhất trong kho lưu trữ | cuốn gia phả. */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.95fr)]">
            <LatestAssets treeId={treeId} />
            <section className={`${surfaceCardClass} h-full p-5`}>
              <CardHeader
                Icon={BookOpen}
                title="Cuốn gia phả"
                to={`/trees/${treeId}/book`}
              />
              {data.latestBook ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-neutral-50 p-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-accent-deep ring-1 ring-[#ead9b9]">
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
                <EmptyList Icon={BookOpen}>Chưa có bản gia phả nào được tạo.</EmptyList>
              )}
            </section>
          </div>

          {canEdit && (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-[#e3b9b2] bg-[#fffaf9] p-5">
              <div className="min-w-0 flex-1 basis-80">
                <h2 className="mt-0 mb-1 font-display text-lg font-semibold text-[#8d3d32]">Xóa gia phả</h2>
                <p className={hintClass}>
                  Xóa gia phả cùng toàn bộ quan hệ, sự kiện, các bản gia phả đã xuất và những thành viên
                  chỉ thuộc gia phả này. Không thể hoàn tác.
                </p>
              </div>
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
    </main>
  );
}
