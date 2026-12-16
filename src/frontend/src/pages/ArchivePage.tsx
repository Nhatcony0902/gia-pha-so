import type {
  ArchiveAlbum,
  ArchiveAsset,
  ArchiveQuery,
  ArchiveSort,
  AssetKindGroup,
} from "@family-tree/shared-types";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpNarrowWide,
  CalendarDays,
  FolderMinus,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Images,
  LayoutGrid,
  Pencil,
  ScanFace,
  Search,
  Trash2,
  Upload,
  UserRound,
  UserRoundCheck,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import {
  SelectionBar,
  selectionDangerButtonClass,
  selectionIconButtonClass,
} from "../components/SelectionBar";
import { Avatar } from "../components/ui/Avatar";
import { LoadingLine } from "../components/ui/LoadingLine";
import { Select } from "../components/ui/Select";
import {
  SideNavRow,
  sideColumnClass,
  sideSectionTitleClass as sectionTitleClass,
} from "../components/ui/SideNavRow";
import {
  createAlbum,
  deleteAlbum,
  deleteAsset,
  getArchive,
  getArchiveDates,
  getArchiveSummary,
  setAssetsAlbum,
  updateAlbum,
} from "../features/archive/api";
import {
  formatShortDate,
  groupAssets,
  kindGroupIcon,
  kindGroupLabel,
  localDayKey,
} from "../features/archive/asset-utils";
import { AssetTile } from "../features/archive/AssetTile";
import { AssetViewer } from "../features/archive/AssetViewer";
import { UploadDialog } from "../features/archive/UploadDialog";
import { FacesPanel, useFaceReview, type FacesTab } from "../features/faces/FacesPanel";
import { usePublicView } from "../features/family-tree/usePublicView";
import { DateScrubber } from "../features/events/DateScrubber";
import { personLabel } from "../lib/person-label";
import { useAutoLoad } from "../lib/useAutoLoad";
import { compactPrimaryButtonClass, surfaceCardClass } from "../lib/ui-classes";

type View = "all" | "albums" | "faces";
type AlbumType = "normal" | "event" | "profile";

const pageHeaderClass = "z-3 border-b border-border-default bg-surface-soft px-5";
const searchInputClass =
  "w-full min-h-9 rounded-control border border-border-control bg-surface py-1.5 pr-3 pl-9 text-sm text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-focus";
const nameInputClass =
  "w-full min-w-0 rounded-none border-0 border-b border-focus bg-transparent px-0 py-0.5 text-sm font-semibold text-ink outline-none";
const NO_ALBUM = "__none__";
const plainIconClass =
  "inline-grid shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 text-ink-subtle outline-none";
const iconButtonClass =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-soft no-underline hover:bg-surface-hover hover:text-ink";
const DAY_GAP = 24;
const weekday = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
function shortDayLabel(key: string) {
  const [year, month, day] = key.split("-").map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  const today = localDayKey(new Date());
  if (key === today) return "Hôm nay";
  if (key === localDayKey(new Date(Date.now() - 86_400_000))) return "Hôm qua";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${weekday[date.getDay()]}, ${pad(day)}/${pad(month)}/${year}`;
}
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";
const KIND_GROUPS: AssetKindGroup[] = ["MEDIA", "DOCUMENT", "LINK"];
const ALBUM_TYPES: Array<[AlbumType, string, LucideIcon]> = [
  ["normal", "Album", FolderOpen],
  ["event", "Sự kiện", CalendarDays],
  ["profile", "Hồ sơ", UserRound],
];
const albumTypeLabel: Record<AlbumType, string> = { normal: "Album", event: "Sự kiện", profile: "Hồ sơ" };
const PAGE_SIZE = 60;
const TILE_MIN = 140;
const TILE_MIN_NARROW = 104;
const TILE_GAP = 8;

const readOnlyHere = (asset: ArchiveAsset) => asset.source === "PROFILE";

function NameInput({
  initial = "",
  placeholder,
  busy,
  onSubmit,
  onCancel,
  className = nameInputClass,
}: {
  initial?: string;
  placeholder?: string;
  busy?: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    const name = value.trim();
    done.current = true;
    if (save && name && name !== initial) onSubmit(name);
    else onCancel();
  };
  return (
    <input
      autoFocus
      aria-label="Tên album"
      className={className}
      value={value}
      maxLength={120}
      placeholder={placeholder}
      disabled={busy}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(true);
        else if (event.key === "Escape") finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

export function ArchivePage() {
  const { treeId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  const notice = useNotifications();

  const publicView = usePublicView(treeId);
  const view: View =
    params.get("view") === "faces" && publicView !== true
      ? "faces"
      : params.get("view") && params.get("view") !== "faces"
        ? "albums"
        : "all";
  const facesTab: FacesTab = params.get("faces") === "people" ? "people" : "pending";
  const facePerson = view === "faces" && facesTab === "people" ? params.get("facePerson") : null;
  const faceReview = useFaceReview(treeId, publicView === false);
  const albumId = view === "albums" ? (params.get("albumId") ?? "") : "";
  const eventId = view === "albums" ? (params.get("eventId") ?? "") : "";
  const personId = view === "albums" ? (params.get("personId") ?? "") : "";
  const albumType: AlbumType = eventId
    ? "event"
    : personId
      ? "profile"
      : albumId
        ? "normal"
        : (ALBUM_TYPES.find(([type]) => type === params.get("type"))?.[0] ??
          (params.get("view") === "events" ? "event" : params.get("view") === "people" ? "profile" : "normal"));
  const kind = KIND_GROUPS.find((item) => item === params.get("kind"));
  const uploadedById = params.get("uploadedById") ?? "";
  const sort = (params.get("sort") as ArchiveSort | null) ?? "newest";
  const q = params.get("q") ?? "";
  const [search, setSearch] = useState(q);
  const [faceSearch, setFaceSearch] = useState("");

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
  const closeAlbum = () => update({ albumId: undefined, eventId: undefined, personId: undefined });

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
  const albums = summary.data?.albums ?? [];
  const eventAlbums = summary.data?.eventAlbums ?? [];
  const profileAlbums = summary.data?.profileAlbums ?? [];
  const album = albums.find((item) => item.id === albumId);
  const eventAlbum = eventAlbums.find((item) => item.id === eventId);
  const profileAlbum = profileAlbums.find((item) => item.person.id === personId);
  const openAlbum = Boolean(albumId || eventId || personId);
  const readOnlyAlbum = Boolean(eventId || personId);

  const showingGrid = view === "all" || openAlbum;

  const query: ArchiveQuery = useMemo(
    () => ({
      kind,
      q: q || undefined,
      uploadedById: uploadedById || undefined,
      sort,
      albumId: albumId || undefined,
      eventId: eventId || undefined,
      personId: personId || undefined,
      limit: PAGE_SIZE,
    }),
    [kind, q, uploadedById, sort, albumId, eventId, personId],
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
  const groups = useMemo(() => groupAssets(assets, "day"), [assets]);
  const albumName = useMemo(
    () => new Map((summary.data?.albums ?? []).map((item) => [item.id, item.name])),
    [summary.data],
  );

  const dates = useQuery({
    queryKey: ["archive", treeId, "dates", query],
    queryFn: () => getArchiveDates(treeId, query),
    enabled: Boolean(treeId && showingGrid),
  });
  const railDays = useMemo(() => {
    const days: Array<{ key: string; date: string }> = [];
    for (const date of dates.data?.dates ?? []) {
      const key = localDayKey(date);
      if (days.at(-1)?.key !== key) days.push({ key, date });
    }
    return days;
  }, [dates.data]);
  const railIndex = useMemo(
    () => new Map(railDays.map((day, index) => [day.key, index])),
    [railDays],
  );
  const railDates = useMemo(() => railDays.map((day) => day.date), [railDays]);
  const feedRef = useRef<HTMLDivElement>(null);
  const [pendingDay, setPendingDay] = useState<{ key: string; seq: number } | null>(null);
  const jumpTo = useCallback(
    (index: number) => {
      const day = railDays[index];
      if (!day) return;
      if (index === 0) {
        window.scrollTo({ top: 0 });
        return;
      }
      setPendingDay((current) => ({ key: day.key, seq: (current?.seq ?? 0) + 1 }));
    },
    [railDays],
  );
  useLayoutEffect(() => {
    if (!pendingDay) return;
    const section = feedRef.current?.querySelector<HTMLElement>(
      `[data-day="${pendingDay.key}"]`,
    );
    if (section) {
      section.scrollIntoView({ block: "start" });
      setPendingDay(null);
    } else if (list.hasNextPage) {
      if (!list.isFetchingNextPage) void list.fetchNextPage();
    } else if (!list.isFetching) setPendingDay(null);
  }, [pendingDay, assets.length, list.hasNextPage, list.isFetchingNextPage, list.isFetching]);

  const [feedWidth, setFeedWidth] = useState(0);
  useEffect(() => {
    const node = feedRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setFeedWidth(Math.floor(node.clientWidth)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [showingGrid]);
  const layout = useMemo(() => {
    if (!feedWidth) return null;
    const min = feedWidth < 520 ? TILE_MIN_NARROW : TILE_MIN;
    const columns = Math.max(2, Math.floor((feedWidth + TILE_GAP) / (min + TILE_GAP)));
    const tile = (feedWidth - (columns - 1) * TILE_GAP) / columns;
    const widthOf = (span: number) => span * tile + (span - 1) * TILE_GAP;
    const rows: Array<Array<{ group: (typeof groups)[number]; span: number }>> = [];
    let used = 0;
    for (const group of groups) {
      const span = Math.min(group.assets.length, columns);
      const row = rows.at(-1);
      if (row && used + DAY_GAP + widthOf(span) <= feedWidth + 0.5) {
        row.push({ group, span });
        used += DAY_GAP + widthOf(span);
      } else {
        rows.push([{ group, span }]);
        used = widthOf(span);
      }
    }
    return { rows, widthOf };
  }, [feedWidth, groups]);

  const sentinel = useAutoLoad({
    hasMore: Boolean(showingGrid && list.hasNextPage),
    loading: list.isFetching,
    onLoad: () => void list.fetchNextPage(),
  });

  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  useEffect(() => setSelectedIds(new Set()), [view, albumId, eventId, personId]);

  const canContribute = Boolean(summary.data?.canContribute);
  const editableAlbums = albums.filter((item) => item.canEdit && item.id !== albumId);
  const canAlbum = !readOnlyAlbum && (Boolean(album?.canEdit) || editableAlbums.length > 0);
  const selectable = (asset: ArchiveAsset) =>
    asset.source === "ARCHIVE"
      ? !readOnlyAlbum && (asset.canDelete || canAlbum)
      : asset.source === "EVENT" && asset.canDelete;
  const selected = assets.filter((asset) => selectedIds.has(asset.id));
  const selecting = selected.length > 0;
  const deletable = selected.filter((asset) => asset.canDelete);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const toggleSelected = (id: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["archive", treeId] }),
      client.invalidateQueries({ queryKey: ["archive-summary", treeId] }),
    ]);

  const moveSelected = useMutation({
    mutationFn: (target: string | null) =>
      setAssetsAlbum(
        treeId,
        selected.map((asset) => asset.id),
        target,
      ),
    onSuccess: async (result) => {
      await refresh();
      setSelectedIds(new Set());
      notice.toast(result.album ? `Đã chuyển sang album ${result.album.name}` : "Đã bỏ khỏi album", "success");
    },
    onError: (error) => notice.alert("Không thể chuyển album", errorText(error)),
  });
  const removeAssets = useMutation({
    mutationFn: async (items: ArchiveAsset[]) => {
      const results = await Promise.allSettled(items.map((asset) => deleteAsset({ treeId }, asset.id)));
      return results.filter((result) => result.status === "rejected").length;
    },
    onSuccess: async (failed, items) => {
      await refresh();
      setSelectedIds(new Set());
      if (failed)
        notice.alert("Không xóa được một số tư liệu", `${failed}/${items.length} tư liệu chưa xóa được.`);
      else notice.toast(`Đã xóa ${items.length} tư liệu`, "success");
    },
  });
  const confirmRemoveAssets = async () => {
    if (
      await notice.confirm(
        `Xóa ${deletable.length} tư liệu?`,
        "Tư liệu sẽ bị xóa vĩnh viễn khỏi kho, sự kiện và album.",
      )
    )
      removeAssets.mutate(deletable);
  };
  const confirmRemoveAlbum = async (target: ArchiveAlbum) => {
    if (
      await notice.confirm(
        "Xóa album?",
        `Album "${target.name}" sẽ bị xóa. Tư liệu trong album vẫn còn trong kho.`,
      )
    )
      removeAlbum.mutate(target);
  };
  const saveName = useMutation({
    mutationFn: ({ id, name }: { id: string | null; name: string }) =>
      id ? updateAlbum(treeId, id, { name }) : createAlbum(treeId, { name }),
    onSuccess: async (_saved, { id }) => {
      setNaming(null);
      await refresh();
      notice.toast(id ? "Đã đổi tên album" : "Đã tạo album", "success");
    },
    onError: (error) => {
      setNaming(null);
      notice.alert("Không thể lưu album", errorText(error));
    },
  });
  const removeAlbum = useMutation({
    mutationFn: (target: ArchiveAlbum) => deleteAlbum(treeId, target.id),
    onSuccess: async () => {
      update({ albumId: undefined });
      await refresh();
      notice.toast("Đã xóa album", "success");
    },
    onError: (error) => notice.alert("Không thể xóa album", errorText(error)),
  });

  const hasFilters = Boolean(kind || q || uploadedById);
  const treeName = summary.data?.treeName ?? "Gia phả";

  const openAsset = (asset: ArchiveAsset) =>
    setViewerIndex(assets.findIndex((item) => item.id === asset.id));

  const albumSections: Array<{ type: AlbumType; title: string; items: CardItem[] }> = [
    {
      type: "normal",
      title: "Album",
      items: albums.map((item) => ({
        id: item.id,
        title: item.name,
        subtitle: `${item.assetCount} tư liệu`,
        image: item.coverUrl,
        Icon: FolderOpen,
        canRename: item.canEdit,
        onDelete: item.canEdit ? () => void confirmRemoveAlbum(item) : undefined,
        onClick: () => update({ albumId: item.id }),
      })),
    },
    {
      type: "event",
      title: "Sự kiện",
      items: eventAlbums.map((item) => ({
        id: item.id,
        title: item.title,
        subtitle: `${formatShortDate(item.startAt)} · ${item.count} tư liệu`,
        image: item.coverUrl,
        Icon: CalendarDays,
        onClick: () => update({ eventId: item.id }),
      })),
    },
    {
      type: "profile",
      title: "Hồ sơ",
      items: profileAlbums.map((item) => ({
        id: item.person.id,
        title: personLabel(item.person),
        subtitle: `${item.count} tư liệu`,
        image: item.coverUrl ?? item.avatarUrl,
        Icon: UserRound,
        onClick: () => update({ personId: item.person.id }),
      })),
    },
  ];
  const albumKeyword = q.toLocaleLowerCase("vi");
  const listedSections = albumSections.map((section) => {
    const items = section.items.filter((item) =>
      item.title.toLocaleLowerCase("vi").includes(albumKeyword),
    );
    return { ...section, items: sort === "oldest" ? [...items].reverse() : items };
  });
  const shownSections = listedSections.filter(
    (section) =>
      section.type === albumType &&
      (section.items.length > 0 || (section.type === "normal" && canContribute)),
  );

  const openType: AlbumType = eventId ? "event" : personId ? "profile" : "normal";
  const openTitle =
    album?.name ??
    eventAlbum?.title ??
    (profileAlbum ? personLabel(profileAlbum.person) : null) ??
    "Đang tải…";
  const openLink = eventAlbum
    ? `/trees/${treeId}/events/${eventAlbum.id}`
    : profileAlbum
      ? `/trees/${treeId}/persons/${profileAlbum.person.id}`
      : null;
  const openMeta = album
    ? `${album.assetCount} tư liệu`
    : eventAlbum
      ? `${formatShortDate(eventAlbum.startAt)} · ${eventAlbum.count} tư liệu`
      : profileAlbum
        ? `${profileAlbum.count} tư liệu`
        : "";
  const OpenIcon = ALBUM_TYPES.find(([type]) => type === openType)![2];

  const busySelection = moveSelected.isPending || removeAssets.isPending;
  const canLeaveAlbum = Boolean(album?.canEdit) || selected.some((asset) => asset.album);
  const allArchive = selected.every((asset) => asset.source === "ARCHIVE");
  const selectionTools = (
    <SelectionBar count={selected.length} onClear={clearSelection}>
      {allArchive && (editableAlbums.length > 0 || canLeaveAlbum) && (
        <Select
          size="sm"
          className="w-48"
          label="Chuyển album"
          value=""
          placeholder={{ label: "Chuyển album", icon: FolderInput }}
          disabled={busySelection}
          onChange={(value) => moveSelected.mutate(value === NO_ALBUM ? null : value)}
          options={[
            ...(canLeaveAlbum ? [{ value: NO_ALBUM, label: "Bỏ khỏi album", icon: FolderMinus }] : []),
            ...editableAlbums.map((item) => ({ value: item.id, label: item.name, icon: FolderOpen })),
          ]}
        />
      )}
      {deletable.length > 0 && (
        <button
          type="button"
          className={selectionDangerButtonClass}
          disabled={busySelection}
          onClick={() => void confirmRemoveAssets()}
          aria-label={`Xóa ${deletable.length} tư liệu`}
          title={`Xóa ${deletable.length} tư liệu`}
        >
          <Trash2 size={18} />
        </button>
      )}
    </SelectionBar>
  );

  const goTo = (next: View, type?: AlbumType, faces?: FacesTab) =>
    update({
      view: next === "all" ? undefined : next,
      type: next === "albums" && type !== "normal" ? type : undefined,
      faces: next === "faces" && faces === "people" ? "people" : undefined,
      facePerson: undefined,
      albumId: undefined,
      eventId: undefined,
      personId: undefined,
    });

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page text-ink">
      <PageBreadcrumbBar
        items={[
          { label: treeName, to: `/trees/${treeId}/overview` },
          { label: "Kho lưu trữ" },
        ]}
        headerClassName={pageHeaderClass}
      >
        {canContribute && !readOnlyAlbum && !selecting && view !== "faces" && (
          <button
            type="button"
            className={compactPrimaryButtonClass}
            onClick={() => setUploading(true)}
          >
            <Upload size={16} /> <span className="max-sm:sr-only">Thêm tư liệu</span>
          </button>
        )}
      </PageBreadcrumbBar>

      <div className="grid items-start lg:grid-cols-[17rem_minmax(0,1fr)_3.5rem]">
        <aside
          aria-label="Chế độ xem và bộ lọc"
          className={sideColumnClass}
        >
          <nav aria-label="Chế độ xem" className="grid gap-0.5">
            <SideNavRow
              active={view === "all"}
              onClick={() => goTo("all")}
              Icon={Images}
              label="Tất cả"
              count={summary.data?.total}
            />
            {ALBUM_TYPES.map(([type, label, Icon]) => (
              <SideNavRow
                key={type}
                active={view === "albums" && albumType === type}
                onClick={() => goTo("albums", type)}
                Icon={Icon}
                label={label}
                count={
                  summary.data
                    ? albumSections.find((section) => section.type === type)!.items.length
                    : undefined
                }
              />
            ))}
          </nav>

          {faceReview.data?.available && (
            <section aria-label="Khuôn mặt">
              <h2 className={sectionTitleClass}>Khuôn mặt</h2>
              <div className="grid gap-0.5">
                <SideNavRow
                  active={view === "faces" && facesTab === "pending"}
                  onClick={() => goTo("faces", undefined, "pending")}
                  Icon={ScanFace}
                  label="Chưa xác định"
                  count={faceReview.data.groups.length}
                />
                <SideNavRow
                  active={view === "faces" && facesTab === "people"}
                  onClick={() => goTo("faces", undefined, "people")}
                  Icon={UserRoundCheck}
                  label="Đã xác nhận"
                  count={faceReview.data.people.length}
                />
              </div>
            </section>
          )}

          {view === "faces" && facesTab === "people" && !facePerson && (
            <section aria-label="Bộ lọc khuôn mặt" className="grid gap-2">
              <h2 className={`${sectionTitleClass} mb-0`}>Bộ lọc</h2>
              <label className="relative">
                <Search
                  size={15}
                  className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
                />
                <input
                  type="search"
                  className={searchInputClass}
                  placeholder="Tìm người"
                  aria-label="Tìm người"
                  value={faceSearch}
                  onChange={(input) => setFaceSearch(input.target.value)}
                />
              </label>
            </section>
          )}

          {view !== "faces" && (
            <section aria-label="Bộ lọc tư liệu" className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className={`${sectionTitleClass} mb-0`}>Bộ lọc</h2>
                {hasFilters && (
                  <button
                    type="button"
                    className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-semibold text-accent-deep"
                    onClick={() => {
                      setSearch("");
                      update({ kind: undefined, q: undefined, uploadedById: undefined });
                    }}
                  >
                    <X size={13} /> Bỏ lọc
                  </button>
                )}
              </div>
              <label className="relative">
                <Search
                  size={15}
                  className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
                />
                <input
                  type="search"
                  className={searchInputClass}
                  placeholder="Tìm tư liệu"
                  aria-label="Tìm tư liệu"
                  value={search}
                  onChange={(input) => setSearch(input.target.value)}
                />
              </label>
            </section>
          )}

          {showingGrid && (
            <>
              <section aria-label="Loại tư liệu">
                <h2 className={sectionTitleClass}>Loại</h2>
                <div className="grid gap-0.5">
                  <SideNavRow
                    active={!kind}
                    onClick={() => update({ kind: undefined })}
                    Icon={LayoutGrid}
                    label="Tất cả"
                    count={summary.data?.total}
                  />
                  {KIND_GROUPS.map((item) => (
                    <SideNavRow
                      key={item}
                      active={kind === item}
                      onClick={() => update({ kind: kind === item ? undefined : item })}
                      Icon={kindGroupIcon[item]}
                      label={kindGroupLabel[item]}
                      count={summary.data?.kinds[item]}
                    />
                  ))}
                </div>
              </section>

              <section aria-label="Người tải lên">
                <h2 className={sectionTitleClass}>Người tải lên</h2>
                <Select
                  size="sm"
                  label="Người tải lên"
                  value={uploadedById}
                  onChange={(value) => update({ uploadedById: value || undefined })}
                  options={[
                    { value: "", label: "Mọi người", icon: UsersRound },
                    ...(summary.data?.uploaders ?? []).map((item) => ({
                      value: item.id,
                      label: item.name,
                      description: `${item.count} tư liệu`,
                      avatar: { name: item.name, src: item.avatarUrl },
                      code: item.code,
                    })),
                  ]}
                />
              </section>
            </>
          )}

          {view !== "faces" && (
            <section aria-label="Sắp xếp">
              <h2 className={sectionTitleClass}>Sắp xếp</h2>
              <div className="grid gap-0.5">
                {(
                  [
                    ["newest", "Mới nhất", ArrowDownWideNarrow],
                    ["oldest", "Cũ nhất", ArrowUpNarrowWide],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <SideNavRow
                    key={value}
                    active={sort === value}
                    onClick={() => update({ sort: value === "newest" ? undefined : value })}
                    Icon={Icon}
                    label={label}
                  />
                ))}
              </div>
            </section>
          )}
        </aside>

        <section className="min-w-0 px-4 py-5 lg:px-6" aria-label="Tư liệu">
          {summary.isError && (
            <p className="text-[#8d3d32]">{errorText(summary.error)}</p>
          )}

          {view === "faces" ? (
            <FacesPanel
              treeId={treeId}
              tab={facesTab}
              personId={facePerson}
              onOpenPerson={(id) => update({ facePerson: id ?? undefined })}
              query={faceSearch}
            />
          ) : openAlbum ? (
            <header className="mb-5 flex min-h-12 flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={closeAlbum}
                className={iconButtonClass}
                aria-label="Quay lại danh sách album"
                title="Quay lại"
              >
                <ArrowLeft size={20} />
              </button>
              {eventAlbum && (
                <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-neutral-250 text-ink-subtle">
                  {eventAlbum.coverUrl ? (
                    <img src={eventAlbum.coverUrl} alt="" className="size-full object-cover" />
                  ) : (
                    <CalendarDays size={20} />
                  )}
                </span>
              )}
              {profileAlbum && (
                <Avatar
                  name={profileAlbum.person.fullName}
                  src={profileAlbum.avatarUrl}
                  gender={profileAlbum.gender}
                  deceased={profileAlbum.isDeceased}
                  size="md"
                  className="shrink-0"
                />
              )}
              <div className="grid min-w-0 flex-1 gap-1">
                {album && naming === album.id ? (
                  <NameInput
                    initial={album.name}
                    busy={saveName.isPending}
                    className={`${nameInputClass} font-display text-xl`}
                    onSubmit={(name) => saveName.mutate({ id: album.id, name })}
                    onCancel={() => setNaming(null)}
                  />
                ) : (
                  <div className="flex min-w-0 items-center gap-2">
                    <h1 className="m-0 truncate font-display text-xl leading-tight font-semibold">
                      {openLink ? (
                        <Link
                          to={openLink}
                          className="text-ink no-underline hover:underline"
                          title={eventAlbum ? "Mở trang sự kiện" : "Mở trang hồ sơ"}
                        >
                          {openTitle}
                        </Link>
                      ) : (
                        openTitle
                      )}
                    </h1>
                    {album?.canEdit && (
                      <button
                        type="button"
                        className={plainIconClass}
                        onClick={() => setNaming(album.id)}
                        aria-label="Đổi tên album"
                        title="Đổi tên"
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                  </div>
                )}
                <span className="flex min-w-0 items-center gap-1 truncate text-sm text-ink-subtle">
                  <OpenIcon size={13} className="shrink-0" /> {albumTypeLabel[openType]}
                  {openMeta && ` · ${openMeta}`}
                </span>
              </div>
            </header>
          ) : (
            <PageHeading title={view === "albums" ? albumTypeLabel[albumType] : "Kho lưu trữ"} />
          )}
          {selecting && selectionTools}

          {view === "albums" && !openAlbum && (
            <div className="grid gap-6">
              {summary.isSuccess && !shownSections.length && (
                <p className="m-0 text-sm text-ink-muted">Chưa có album nào.</p>
              )}
              {shownSections.map((section) => (
                <section key={section.type} aria-label={section.title} className="grid gap-3">
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4">
                    {section.type === "normal" && canContribute && (
                      <NewAlbumCard
                        naming={naming === "new"}
                        busy={saveName.isPending}
                        onStart={() => setNaming("new")}
                        onSubmit={(name) => saveName.mutate({ id: null, name })}
                        onCancel={() => setNaming(null)}
                      />
                    )}
                    {section.items.map((item) => (
                      <AlbumCard
                        key={item.id}
                        item={item}
                        renaming={naming === item.id}
                        busy={saveName.isPending}
                        onRename={() => setNaming(item.id)}
                        onRenameSubmit={(name) => saveName.mutate({ id: item.id, name })}
                        onRenameCancel={() => setNaming(null)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {showingGrid && (
            <div ref={feedRef} className="min-w-0">
              {list.isLoading && <LoadingLine text="Đang tải tư liệu…" />}
              {list.isError && <p className="text-[#8d3d32]">{errorText(list.error)}</p>}
              {list.isSuccess && !assets.length && (
                <div className="rounded-xl border border-dashed border-border-default p-10 text-center text-sm text-ink-muted">
                  <Images className="mx-auto mb-2" size={26} />
                  {hasFilters ? "Không có tư liệu phù hợp." : "Chưa có tư liệu."}
                </div>
              )}
              {layout && (
                <div className="grid gap-y-5">
                  {layout.rows.map((row) => (
                    <div key={row[0]!.group.key} className="flex items-start" style={{ columnGap: DAY_GAP }}>
                      {row.map(({ group, span }) => (
                        <section
                          key={group.key}
                          data-day={group.key}
                          data-post-index={railIndex.get(group.key)}
                          className="min-w-0 shrink-0 scroll-mt-[calc(var(--app-header-h)+4.5rem)]"
                          style={{ width: layout.widthOf(span) }}
                        >
                          <h3 className="sticky top-[calc(var(--app-header-h)+4rem)] z-2 m-0 mb-2 truncate bg-surface-page py-1.5 text-sm font-bold whitespace-nowrap text-ink-soft">
                            {shortDayLabel(group.key)}
                          </h3>
                          <div
                            className="grid gap-2"
                            style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}
                          >
                            {group.assets.map((asset) => (
                              <AssetTile
                                key={asset.id}
                                asset={asset}
                                onOpen={() => openAsset(asset)}
                                showSource={!openAlbum}
                                albumNames={asset.album ? [albumName.get(asset.album.id) ?? asset.album.name] : []}
                                selecting={selecting}
                                selected={selectedIds.has(asset.id)}
                                onToggleSelect={
                                  selectable(asset) ? () => toggleSelected(asset.id) : undefined
                                }
                              />
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              <div ref={sentinel} className="h-6" />
              {list.isFetchingNextPage && <LoadingLine text="Đang tải thêm…" />}
              {list.isSuccess && assets.length > 0 && !list.hasNextPage && (
                <p className="m-0 py-2 text-center text-xs text-ink-subtle">Đã hiện hết tư liệu.</p>
              )}
            </div>
          )}
        </section>

        {showingGrid ? (
          <DateScrubber
            dates={railDates}
            todayIndex={null}
            container={feedRef}
            onJump={jumpTo}
            className="sticky top-[calc(var(--app-header-h)+4rem)] h-[calc(100dvh-var(--app-header-h)-4rem)] py-6 max-lg:hidden"
          />
        ) : (
          <div className="max-lg:hidden" />
        )}
      </div>

      {viewerIndex !== null && viewerIndex >= 0 && assets[viewerIndex] && (
        <AssetViewer
          assets={assets}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          place={{ treeId }}
          treeId={treeId}
          readOnly={readOnlyHere}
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
          albums={albums}
          defaultAlbumId={album?.canEdit ? album.id : undefined}
          onClose={() => setUploading(false)}
          onUploaded={() => void refresh()}
        />
      )}
    </main>
  );
}

type CardItem = {
  id: string;
  title: string;
  subtitle: string;
  image: string | null;
  Icon: LucideIcon;
  canRename?: boolean;
  onDelete?: () => void;
  onClick: () => void;
};

const cardClass = `${surfaceCardClass} group relative cursor-pointer overflow-hidden p-0 text-left outline-none focus-visible:border-focus`;

const cardActivation = (onActivate: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: onActivate,
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate();
    }
  },
});

function AlbumCard({
  item,
  renaming,
  busy,
  onRename,
  onRenameSubmit,
  onRenameCancel,
}: {
  item: CardItem;
  renaming: boolean;
  busy: boolean;
  onRename: () => void;
  onRenameSubmit: (name: string) => void;
  onRenameCancel: () => void;
}) {
  return (
    <div
      className={`${cardClass} hover:border-focus`}
      aria-label={`Mở ${item.title}`}
      {...cardActivation(() => !renaming && item.onClick())}
    >
      <span className="block aspect-[4/3] bg-neutral-250">
        {item.image ? (
          <img src={item.image} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center text-ink-subtle">
            <item.Icon size={30} />
          </span>
        )}
      </span>
      <div className="grid min-w-0 gap-0.5 p-3">
        {renaming ? (
          <NameInput
            initial={item.title}
            busy={busy}
            onSubmit={onRenameSubmit}
            onCancel={onRenameCancel}
          />
        ) : (
          <span className="flex min-w-0 items-center gap-1.5">
            <strong className="min-w-0 truncate text-sm text-ink">{item.title}</strong>
            {(item.canRename || item.onDelete) && (
              <span className="ml-auto flex shrink-0 items-center gap-0.5">
                {item.canRename && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onRename();
                    }}
                    aria-label={`Đổi tên ${item.title}`}
                    title="Đổi tên"
                    className={`${plainIconClass} opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
                  >
                    <Pencil size={14} />
                  </button>
                )}
                {item.onDelete && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      item.onDelete?.();
                    }}
                    aria-label={`Xóa album ${item.title}`}
                    title="Xóa album"
                    className={`${plainIconClass} opacity-0 group-hover:opacity-100 hover:text-[#a33d32] focus-visible:opacity-100`}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </span>
            )}
          </span>
        )}
        <span className="truncate text-xs text-ink-subtle">{item.subtitle}</span>
      </div>
    </div>
  );
}

function NewAlbumCard({
  naming,
  busy,
  onStart,
  onSubmit,
  onCancel,
}: {
  naming: boolean;
  busy: boolean;
  onStart: () => void;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  return (
    <div
      className={`${cardClass} border-dashed hover:border-focus`}
      aria-label="Tạo album mới"
      {...cardActivation(() => !naming && onStart())}
    >
      <span className="grid aspect-[4/3] place-items-center bg-surface-soft text-accent-deep">
        <FolderPlus size={32} />
      </span>
      <div className="grid gap-0.5 p-3">
        {naming ? (
          <NameInput placeholder="Tên album" busy={busy} onSubmit={onSubmit} onCancel={onCancel} />
        ) : (
          <strong className="truncate text-sm text-accent-deep">Tạo album mới</strong>
        )}
        <span className="text-xs text-ink-subtle">&nbsp;</span>
      </div>
    </div>
  );
}
