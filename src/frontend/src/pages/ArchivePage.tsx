import type {
  ArchiveAlbum,
  ArchiveAsset,
  ArchiveQuery,
  ArchiveSort,
  AssetKind,
  AssetSource,
} from "@family-tree/shared-types";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarDays,
  CheckSquare,
  Edit3,
  FolderOpen,
  FolderPlus,
  Images,
  Info,
  Search,
  Trash2,
  Upload,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { Avatar } from "../components/ui/Avatar";
import { CodeBadge } from "../components/ui/Badge";
import type { PickablePerson } from "../components/ui/PersonPicker";
import { Select } from "../components/ui/Select";
import { DialogShell } from "../features/family-tree/ManagementDialogs";
import { getTreePersons } from "../features/family-tree/api";
import {
  addToAlbum,
  createAlbum,
  deleteAlbum,
  getArchive,
  getArchiveSummary,
  removeFromAlbum,
  updateAlbum,
} from "../features/archive/api";
import {
  endOfDayIso,
  formatShortDate,
  groupAssets,
  kindIcon,
  kindLabel,
  sourceLabel,
  startOfDayIso,
  type GroupBy,
} from "../features/archive/asset-utils";
import { AssetTile } from "../features/archive/AssetTile";
import { AssetViewer } from "../features/archive/AssetViewer";
import { UploadDialog } from "../features/archive/UploadDialog";
import { personLabel } from "../lib/person-label";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
  formTextareaClass,
  surfaceCardClass,
} from "../lib/ui-classes";

type View = "all" | "albums" | "people" | "events";

const pageHeaderClass =
  "z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8";
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";
const KINDS: AssetKind[] = ["IMAGE", "VIDEO", "DOCUMENT", "LINK"];
const SOURCES: AssetSource[] = ["ARCHIVE", "EVENT", "PROFILE"];
const PAGE_SIZE = 60;

const chipClass = (active: boolean) =>
  `inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${active ? "border-focus bg-neutral-200 text-accent-deep" : "border-border-default bg-white text-ink-soft hover:bg-surface-hover"}`;

export function ArchivePage() {
  const { treeId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  const notice = useNotifications();

  const view = (params.get("view") as View | null) ?? "all";
  const albumId = params.get("albumId") ?? "";
  const personId = params.get("personId") ?? "";
  const eventId = params.get("eventId") ?? "";
  const kind = (params.get("kind") as AssetKind | null) ?? undefined;
  const source = (params.get("source") as AssetSource | null) ?? undefined;
  const uploadedById = params.get("uploadedById") ?? "";
  const fromDay = params.get("from") ?? "";
  const toDay = params.get("to") ?? "";
  const sort = (params.get("sort") as ArchiveSort | null) ?? "newest";
  const groupBy = (params.get("group") as GroupBy | null) ?? "day";
  const q = params.get("q") ?? "";
  const [search, setSearch] = useState(q);

  const update = (patch: Record<string, string | undefined>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(patch))
          if (value) next.set(key, value);
          else next.delete(key);
        return next;
      },
      { replace: true },
    );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (search.trim() !== q) update({ q: search.trim() || undefined });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const summary = useQuery({
    queryKey: ["archive-summary", treeId],
    queryFn: () => getArchiveSummary(treeId),
    enabled: Boolean(treeId),
  });
  const personsQuery = useQuery({
    queryKey: ["tree-persons", treeId],
    queryFn: () => getTreePersons(treeId),
    enabled: Boolean(treeId),
  });
  const persons: PickablePerson[] = personsQuery.data?.persons ?? [];
  const events = summary.data?.events ?? [];
  const albums = summary.data?.albums ?? [];
  const album = albums.find((item) => item.id === albumId);
  const person = summary.data?.people.find((item) => item.person.id === personId);
  const event = events.find((item) => item.id === eventId);

  // Danh sách chỉ tải khi đang xem lưới: tất cả, hoặc đã chọn album/người/sự kiện.
  const showingGrid =
    view === "all" ||
    (view === "albums" && albumId) ||
    (view === "people" && personId) ||
    (view === "events" && eventId);

  const query: ArchiveQuery = useMemo(
    () => ({
      kind,
      source,
      q: q || undefined,
      uploadedById: uploadedById || undefined,
      from: fromDay ? startOfDayIso(fromDay) : undefined,
      to: toDay ? endOfDayIso(toDay) : undefined,
      sort,
      albumId: view === "albums" ? albumId || undefined : undefined,
      personId: view === "people" ? personId || undefined : undefined,
      eventId: view === "events" ? eventId || undefined : undefined,
      limit: PAGE_SIZE,
    }),
    [kind, source, q, uploadedById, fromDay, toDay, sort, view, albumId, personId, eventId],
  );

  const list = useInfiniteQuery({
    queryKey: ["archive", treeId, query],
    queryFn: ({ pageParam }) => getArchive(treeId, { ...query, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(treeId && showingGrid),
  });
  const assets = useMemo(
    () => list.data?.pages.flatMap((page) => page.assets) ?? [],
    [list.data],
  );
  const groups = useMemo(() => groupAssets(assets, groupBy), [assets, groupBy]);

  // Tự tải thêm khi cuộn tới cuối.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !list.hasNextPage) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !list.isFetchingNextPage) void list.fetchNextPage();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [list.hasNextPage, list.isFetchingNextPage, assets.length]);

  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [albumDialog, setAlbumDialog] = useState<ArchiveAlbum | "new" | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    setSelecting(false);
    setSelected([]);
  }, [view, albumId, personId, eventId]);

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["archive", treeId] }),
      client.invalidateQueries({ queryKey: ["archive-summary", treeId] }),
    ]);

  const addSelected = useMutation({
    mutationFn: (target: string) => addToAlbum(treeId, target, selected),
    onSuccess: async (result) => {
      await refresh();
      setSelecting(false);
      setSelected([]);
      notice.toast(`Đã thêm vào album ${result.name}`, "success");
    },
    onError: (error) => notice.alert("Không thể thêm vào album", errorText(error)),
  });
  const removeSelected = useMutation({
    mutationFn: async () => {
      for (const assetId of selected) await removeFromAlbum(treeId, albumId, assetId);
    },
    onSuccess: async () => {
      await refresh();
      setSelecting(false);
      setSelected([]);
      notice.toast("Đã bỏ khỏi album", "success");
    },
    onError: (error) => notice.alert("Không thể bỏ khỏi album", errorText(error)),
  });
  const removeAlbum = useMutation({
    mutationFn: (target: ArchiveAlbum) => deleteAlbum(treeId, target.id),
    onSuccess: async () => {
      update({ albumId: undefined });
      await refresh();
      notice.toast("Đã xóa album. Tư liệu trong album vẫn còn trong kho.", "success");
    },
    onError: (error) => notice.alert("Không thể xóa album", errorText(error)),
  });

  const canContribute = Boolean(summary.data?.canContribute);
  const editableAlbums = albums.filter((item) => item.canEdit);
  const hasFilters = Boolean(kind || source || q || uploadedById || fromDay || toDay);
  const treeName = summary.data?.treeName ?? "Gia phả";

  const openAsset = (asset: ArchiveAsset) =>
    setViewerIndex(assets.findIndex((item) => item.id === asset.id));

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[
          { label: treeName, to: `/trees/${treeId}/overview` },
          { label: "Kho lưu trữ" },
        ]}
        headerClassName={pageHeaderClass}
      >
        {canContribute && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => setAlbumDialog("new")}
            >
              <FolderPlus size={16} /> Tạo album
            </button>
            <button
              type="button"
              className={compactPrimaryButtonClass}
              onClick={() => setUploading(true)}
            >
              <Upload size={16} /> Thêm tư liệu
            </button>
          </div>
        )}
      </PageBreadcrumbBar>
      <PageHeading title="Kho lưu trữ" className="mb-2" />
      <p className="mt-0 mb-4 text-sm text-ink-subtle">
        Ảnh, video, tài liệu và liên kết của dòng họ: tải thẳng vào kho, từ các sự
        kiện và từ hồ sơ thành viên.
        {summary.data &&
          ` ${summary.data.total} tư liệu · ${KINDS.map((item) => `${summary.data!.kinds[item]} ${kindLabel[item].toLowerCase()}`).join(" · ")}.`}
      </p>
      {summary.data && !canContribute && (
        <p className="mt-0 mb-4 flex items-start gap-2 rounded-xl border border-border-default bg-neutral-50 p-3 text-sm">
          <Info size={16} className="mt-0.5 shrink-0" />
          Bạn chưa được tải tư liệu thẳng lên kho. Ảnh, tài liệu bạn thêm vào hồ
          sơ của mình hoặc vào sự kiện (nếu có quyền) vẫn hiện ở đây.
        </p>
      )}

      <div role="tablist" className="mb-4 inline-flex flex-wrap rounded-lg bg-surface-raised p-1">
        {(
          [
            ["all", "Theo ngày", CalendarDays],
            ["albums", "Album", FolderOpen],
            ["people", "Theo người", UsersRound],
            ["events", "Theo sự kiện", Images],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={view === value}
            onClick={() =>
              update({
                view: value === "all" ? undefined : value,
                albumId: undefined,
                personId: undefined,
                eventId: undefined,
              })
            }
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-sm font-semibold ${view === value ? "bg-white text-ink shadow-sm" : "bg-transparent text-ink-muted hover:text-ink"}`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {summary.isError && (
        <p className="text-[#8d3d32]">{errorText(summary.error)}</p>
      )}

      {/* Chọn album, người, sự kiện */}
      {view === "albums" && !albumId && (
        <CardGrid
          empty={
            canContribute
              ? "Chưa có album nào. Bấm Tạo album để gom tư liệu theo chủ đề."
              : "Chưa có album nào."
          }
          items={albums.map((item) => ({
            id: item.id,
            title: item.name,
            subtitle: `${item.assetCount} tư liệu${item.createdBy ? ` · ${item.createdBy.name}` : ""}`,
            image: item.coverUrl,
            onClick: () => update({ albumId: item.id }),
          }))}
        />
      )}
      {view === "people" && !personId && (
        <section className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          {!summary.data?.people.length && (
            <p className="col-span-full text-sm text-ink-muted">
              Chưa có tư liệu nào gắn với thành viên.
            </p>
          )}
          {summary.data?.people.map((item) => (
            <button
              key={item.person.id}
              type="button"
              onClick={() => update({ personId: item.person.id })}
              className={`${surfaceCardClass} flex cursor-pointer flex-col items-center gap-2 p-4 text-center hover:border-focus`}
            >
              <Avatar
                name={item.person.fullName}
                src={item.avatarUrl}
                gender={item.gender}
                deceased={item.isDeceased}
                size="xl"
              />
              <span className="flex items-center gap-1 text-sm font-semibold text-ink">
                {item.person.code && <CodeBadge code={item.person.code} />}
                <span className="line-clamp-2">{item.person.fullName}</span>
              </span>
              <span className="text-xs text-ink-subtle">{item.count} tư liệu</span>
            </button>
          ))}
        </section>
      )}
      {view === "events" && !eventId && (
        <CardGrid
          empty="Chưa có sự kiện nào có tư liệu."
          items={events
            .filter((item) => item.count > 0)
            .map((item) => ({
              id: item.id,
              title: item.title,
              subtitle: `${formatShortDate(item.startAt)} · ${item.count} tư liệu`,
              image: item.coverUrl,
              onClick: () => update({ eventId: item.id }),
            }))}
        />
      )}

      {showingGrid && (
        <>
          {(album || person || event || albumId || personId || eventId) && (
            <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <button
                  type="button"
                  onClick={() =>
                    update({ albumId: undefined, personId: undefined, eventId: undefined })
                  }
                  className={compactSecondaryButtonClass}
                  aria-label="Quay lại"
                >
                  <ArrowLeft size={16} />
                </button>
                <div className="min-w-0">
                  <h2 className="m-0 font-display text-2xl">
                    {album?.name ??
                      (person ? personLabel(person.person) : null) ??
                      event?.title ??
                      "Đang tải…"}
                  </h2>
                  <p className="m-0 text-sm text-ink-subtle">
                    {album
                      ? (album.description ?? `${album.assetCount} tư liệu`)
                      : person
                        ? `Tư liệu gắn với người này, trong hồ sơ và trên trang cá nhân của họ.`
                        : event
                          ? `${formatShortDate(event.startAt)} · tư liệu của sự kiện và tư liệu được gắn sự kiện này.`
                          : ""}
                  </p>
                  {person && (
                    <Link to={`/trees/${treeId}/persons/${person.person.id}`} className="text-sm">
                      Mở hồ sơ
                    </Link>
                  )}
                  {event && (
                    <Link to={`/trees/${treeId}/events/${event.id}`} className="text-sm">
                      Mở sự kiện
                    </Link>
                  )}
                </div>
              </div>
              {album?.canEdit && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    onClick={() => setAlbumDialog(album)}
                  >
                    <Edit3 size={15} /> Sửa album
                  </button>
                  <button
                    type="button"
                    className={compactDangerButtonClass}
                    disabled={removeAlbum.isPending}
                    onClick={async () => {
                      if (
                        await notice.confirm(
                          "Xóa album?",
                          `Album "${album.name}" sẽ bị xóa. Tư liệu trong album vẫn còn trong kho.`,
                        )
                      )
                        removeAlbum.mutate(album);
                    }}
                  >
                    <Trash2 size={15} /> Xóa album
                  </button>
                </div>
              )}
            </header>
          )}

          {/* Bộ lọc bên trái, danh sách tư liệu bên phải (màn hình hẹp: bộ lọc ở trên). */}
          <div className="grid items-start gap-4 lg:grid-cols-[272px_minmax(0,1fr)]">
            <aside
              aria-label="Bộ lọc tư liệu"
              className={`${surfaceCardClass} grid gap-3 p-3 lg:sticky lg:top-[calc(var(--app-header-h,0px)+1rem)] lg:max-h-[calc(100vh-var(--app-header-h,0px)-2rem)] lg:overflow-y-auto`}
            >
              <h2 className="m-0 text-sm font-bold text-ink-soft">Bộ lọc</h2>
              <div className="grid gap-2">
                <label className="relative">
                  <Search
                    size={15}
                    className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
                  />
                  <input
                    type="search"
                    className={`${formInputClass} min-h-9 py-1.5 pl-9 text-sm`}
                    placeholder="Tìm theo tên, mô tả, người, sự kiện…"
                    aria-label="Tìm tư liệu"
                    value={search}
                    onChange={(input) => setSearch(input.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className={chipClass(!kind)}
                    onClick={() => update({ kind: undefined })}
                  >
                    Tất cả
                  </button>
                  {KINDS.map((item) => {
                    const Icon = kindIcon[item];
                    return (
                      <button
                        key={item}
                        type="button"
                        className={chipClass(kind === item)}
                        onClick={() => update({ kind: kind === item ? undefined : item })}
                      >
                        <Icon size={14} /> {kindLabel[item]}
                        {summary.data && (
                          <span className="text-xs font-normal text-ink-subtle">
                            {summary.data.kinds[item]}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                <div className={formLabelClass}>
                  <span className="text-xs">Nguồn</span>
                  <Select
                    size="sm"
                    label="Nguồn"
                    value={source ?? ""}
                    onChange={(value) => update({ source: value || undefined })}
                    options={[
                      { value: "", label: "Mọi nguồn" },
                      ...SOURCES.map((item) => ({
                        value: item,
                        label: `${sourceLabel[item]}${summary.data ? ` (${summary.data.sources[item]})` : ""}`,
                      })),
                    ]}
                  />
                </div>
                <div className={formLabelClass}>
                  <span className="text-xs">Người tải lên</span>
                  <Select
                    size="sm"
                    label="Người tải lên"
                    value={uploadedById}
                    onChange={(value) => update({ uploadedById: value || undefined })}
                    options={[
                      { value: "", label: "Mọi người" },
                      ...(summary.data?.uploaders ?? []).map((item) => ({
                        value: item.id,
                        label: `${item.name} (${item.count})`,
                      })),
                    ]}
                  />
                </div>
                <label className={formLabelClass}>
                  <span className="text-xs">Từ ngày</span>
                  <input
                    type="date"
                    className={`${formInputClass} min-h-9 py-1.5 text-sm`}
                    value={fromDay}
                    max={toDay || undefined}
                    onChange={(input) => update({ from: input.target.value || undefined })}
                  />
                </label>
                <label className={formLabelClass}>
                  <span className="text-xs">Đến ngày</span>
                  <input
                    type="date"
                    className={`${formInputClass} min-h-9 py-1.5 text-sm`}
                    value={toDay}
                    min={fromDay || undefined}
                    onChange={(input) => update({ to: input.target.value || undefined })}
                  />
                </label>
                <div className={formLabelClass}>
                  <span className="text-xs">Sắp xếp</span>
                  <Select<ArchiveSort>
                    size="sm"
                    label="Sắp xếp"
                    value={sort}
                    onChange={(value) => update({ sort: value === "newest" ? undefined : value })}
                    options={[
                      { value: "newest", label: "Mới nhất trước" },
                      { value: "oldest", label: "Cũ nhất trước" },
                    ]}
                  />
                </div>
                <div className={formLabelClass}>
                  <span className="text-xs">Gom theo</span>
                  <Select<GroupBy>
                    size="sm"
                    label="Gom theo"
                    value={groupBy}
                    onChange={(value) => update({ group: value === "day" ? undefined : value })}
                    options={[
                      { value: "day", label: "Ngày" },
                      { value: "month", label: "Tháng" },
                      { value: "year", label: "Năm" },
                    ]}
                  />
                </div>
              </div>
              {hasFilters && (
                <button
                  type="button"
                  className="inline-flex w-fit cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-sm font-semibold text-accent-deep"
                  onClick={() => {
                    setSearch("");
                    update({
                      kind: undefined,
                      source: undefined,
                      q: undefined,
                      uploadedById: undefined,
                      from: undefined,
                      to: undefined,
                    });
                  }}
                >
                  <X size={14} /> Bỏ lọc
                </button>
              )}
            </aside>

            <div className="min-w-0">
              {/* Chọn nhiều để thêm/bỏ album */}
              {(editableAlbums.length > 0 || album?.canEdit) && assets.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    onClick={() => {
                      setSelecting((value) => !value);
                      setSelected([]);
                    }}
                  >
                    <CheckSquare size={15} /> {selecting ? "Thôi chọn" : "Chọn nhiều"}
                  </button>
                  {selecting && (
                    <>
                      <span className="text-sm text-ink-subtle">Đã chọn {selected.length}</span>
                      {album?.canEdit ? (
                        <button
                          type="button"
                          className={compactDangerButtonClass}
                          disabled={!selected.length || removeSelected.isPending}
                          onClick={() => removeSelected.mutate()}
                        >
                          Bỏ khỏi album
                        </button>
                      ) : (
                        <div className="w-56">
                          <Select
                            size="sm"
                            label="Thêm vào album"
                            value=""
                            disabled={!selected.length || addSelected.isPending}
                            onChange={(value) => value && addSelected.mutate(value)}
                            options={[
                              { value: "", label: "Thêm vào album…" },
                              ...editableAlbums.map((item) => ({
                                value: item.id,
                                label: item.name,
                              })),
                            ]}
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
    
              {list.isLoading && <p className="text-sm text-ink-muted">Đang tải tư liệu…</p>}
              {list.isError && <p className="text-[#8d3d32]">{errorText(list.error)}</p>}
              {list.isSuccess && !assets.length && (
                <div className="rounded-xl border border-dashed border-border-default p-10 text-center text-sm text-ink-muted">
                  <Images className="mx-auto mb-2" size={26} />
                  {hasFilters
                    ? "Không có tư liệu nào khớp bộ lọc."
                    : "Chưa có tư liệu nào ở đây."}
                </div>
              )}
              <div className="grid gap-6">
                {groups.map((group) => (
                  <section key={group.key}>
                    <h3 className="sticky top-[var(--app-header-h,0px)] z-2 m-0 mb-2 bg-surface-page py-1 text-sm font-bold text-ink-soft">
                      {group.label}
                      <span className="ml-2 font-normal text-ink-subtle">{group.assets.length}</span>
                    </h3>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
                      {group.assets.map((asset) => (
                        <AssetTile
                          key={asset.id}
                          asset={asset}
                          onOpen={() => openAsset(asset)}
                          selecting={selecting}
                          selected={selected.includes(asset.id)}
                          onToggleSelect={
                            selecting
                              ? () =>
                                  setSelected((current) =>
                                    current.includes(asset.id)
                                      ? current.filter((id) => id !== asset.id)
                                      : [...current, asset.id],
                                  )
                              : undefined
                          }
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
              <div ref={sentinel} className="h-8" />
              {list.hasNextPage && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    disabled={list.isFetchingNextPage}
                    onClick={() => void list.fetchNextPage()}
                  >
                    {list.isFetchingNextPage ? "Đang tải…" : "Tải thêm"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {viewerIndex !== null && viewerIndex >= 0 && assets[viewerIndex] && (
        <AssetViewer
          assets={assets}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          place={{ treeId }}
          treeId={treeId}
          persons={persons}
          events={events}
          albums={albums}
          onChanged={() => void refresh()}
          onDeleted={() => {
            void refresh();
            setViewerIndex((current) =>
              current === null || assets.length <= 1 ? null : Math.min(current, assets.length - 2),
            );
          }}
        />
      )}
      {uploading && summary.data && (
        <UploadDialog
          target={{ type: "archive", treeId }}
          limits={summary.data.limits}
          persons={persons}
          events={events}
          albums={albums}
          defaultAlbumId={view === "albums" && album?.canEdit ? album.id : undefined}
          defaultPersonIds={view === "people" && personId ? [personId] : undefined}
          defaultEventIds={view === "events" && eventId ? [eventId] : undefined}
          onClose={() => setUploading(false)}
          onUploaded={() => void refresh()}
        />
      )}
      {albumDialog && (
        <AlbumDialog
          treeId={treeId}
          album={albumDialog === "new" ? null : albumDialog}
          onClose={() => setAlbumDialog(null)}
          onSaved={(saved) => {
            setAlbumDialog(null);
            void refresh();
            update({ view: "albums", albumId: saved.id });
          }}
        />
      )}
    </main>
  );
}

/** Lưới thẻ có ảnh bìa (album, sự kiện). */
function CardGrid({
  items,
  empty,
}: {
  items: Array<{
    id: string;
    title: string;
    subtitle: string;
    image: string | null;
    onClick: () => void;
  }>;
  empty: string;
}) {
  if (!items.length) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <section className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onClick}
          className={`${surfaceCardClass} cursor-pointer overflow-hidden p-0 text-left hover:border-focus`}
        >
          <span className="block aspect-[4/3] bg-neutral-250">
            {item.image ? (
              <img src={item.image} alt="" loading="lazy" className="size-full object-cover" />
            ) : (
              <span className="grid size-full place-items-center text-ink-subtle">
                <Images size={30} />
              </span>
            )}
          </span>
          <span className="grid gap-0.5 p-3">
            <strong className="truncate text-sm text-ink">{item.title}</strong>
            <span className="truncate text-xs text-ink-subtle">{item.subtitle}</span>
          </span>
        </button>
      ))}
    </section>
  );
}

function AlbumDialog({
  treeId,
  album,
  onClose,
  onSaved,
}: {
  treeId: string;
  album: ArchiveAlbum | null;
  onClose: () => void;
  onSaved: (album: ArchiveAlbum) => void;
}) {
  const notice = useNotifications();
  const [name, setName] = useState(album?.name ?? "");
  const [description, setDescription] = useState(album?.description ?? "");
  const save = useMutation({
    mutationFn: () =>
      album
        ? updateAlbum(treeId, album.id, {
            name: name.trim(),
            description: description.trim() || null,
          })
        : createAlbum(treeId, {
            name: name.trim(),
            description: description.trim() || null,
          }),
    onSuccess: (saved) => {
      notice.toast(album ? "Đã lưu album" : "Đã tạo album", "success");
      onSaved(saved);
    },
    onError: (error) => notice.alert("Không thể lưu album", errorText(error)),
  });
  return (
    <DialogShell title={album ? "Sửa album" : "Tạo album"} onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={(submit) => {
          submit.preventDefault();
          save.mutate();
        }}
      >
        <label className={formLabelClass}>
          Tên album *
          <input
            className={formInputClass}
            value={name}
            maxLength={120}
            required
            onChange={(input) => setName(input.target.value)}
          />
        </label>
        <label className={formLabelClass}>
          Mô tả
          <textarea
            className={formTextareaClass}
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(input) => setDescription(input.target.value)}
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={compactSecondaryButtonClass} onClick={onClose}>
            Hủy
          </button>
          <button
            type="submit"
            className={compactPrimaryButtonClass}
            disabled={save.isPending || !name.trim()}
          >
            {album ? "Lưu" : "Tạo album"}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
