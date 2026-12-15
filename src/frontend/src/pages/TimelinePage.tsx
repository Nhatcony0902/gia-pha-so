import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ArchiveAsset,
  EventCategory,
  ReactionType,
  TimelineEntry,
} from "@family-tree/shared-types";
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Images,
  LayoutGrid,
  Lock,
  MapPin,
  MessageCircle,
  MoonStar,
  Play,
  Plus,
  Search,
  SearchX,
  SlidersHorizontal,
  Users,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { Avatar } from "../components/ui/Avatar";
import { Badge, type BadgeTone } from "../components/ui/Badge";
import { EmptyList } from "../components/ui/EmptyList";
import { Select } from "../components/ui/Select";
import { getArchive } from "../features/archive/api";
import { documentIcon, fileSize, kindIcon, kindLabel } from "../features/archive/asset-utils";
import { AssetViewer } from "../features/archive/AssetViewer";
import {
  acceptEventInvitation,
  declineEventInvitation,
  getTimeline,
  setEventReaction,
} from "../features/events/api";
import {
  categoryLabel,
  categoryTone,
  eventCategories,
  timelineIcon,
} from "../features/events/constants";
import { DateScrubber } from "../features/events/DateScrubber";
import { dateFormat, dayKey, lunarOf, lunarText, timeFormat } from "../features/events/dates";
import { EventComments, patchTimelineEvent } from "../features/events/EventComments";
import { ReactionButton, ReactionCounts, applyReaction } from "../features/events/Reactions";
import { googleMapsSearchUrl } from "../features/location/geo";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  surfaceCardClass,
} from "../lib/ui-classes";

type VisibleCategory = EventCategory | "BIRTH" | "DEATH";

const allCategories: Array<[VisibleCategory, string]> = [
  ...eventCategories,
  ["BIRTH", "Ngày sinh"],
  ["DEATH", "Ngày mất"],
];
const pageHeaderClass = "z-3 border-b border-border-default bg-surface-soft px-5";
const sectionTitleClass = "m-0 mb-2 text-xs font-bold tracking-wide text-ink-subtle uppercase";
const iconButtonClass =
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent text-ink-soft hover:bg-surface-hover";
const postActionClass =
  "inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-transparent px-3 text-sm font-semibold text-ink-soft no-underline transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-55";
/** Trên điện thoại bài chạm hai mép màn hình (không có lề hai bên). */
const postCardClass = `${surfaceCardClass} overflow-hidden max-sm:rounded-none max-sm:border-x-0`;
const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
/** Số bài hiện thêm mỗi lần cuộn tới cuối bản tin. */
const PAGE_SIZE = 10;
/** Số tên người tham gia hiện trên bài, còn lại ghi "và n người khác". */
const PARTICIPANT_NAMES = 3;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";
const isVisual = (asset: ArchiveAsset) => asset.kind === "IMAGE" || asset.kind === "VIDEO";

const relativeFormat = new Intl.RelativeTimeFormat("vi", { numeric: "auto" });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "Hôm nay", "Ngày mai", "Sau 3 ngày", "2 tháng trước"… so với hôm nay, tính theo ngày. */
function relativeDay(value: string, now: Date) {
  const start = new Date(new Date(value).toDateString()).getTime();
  const today = new Date(now.toDateString()).getTime();
  const days = Math.round((start - today) / 86_400_000);
  const abs = Math.abs(days);
  if (abs < 7) return capitalize(relativeFormat.format(days, "day"));
  if (abs < 30) return capitalize(relativeFormat.format(Math.round(days / 7), "week"));
  if (abs < 365) return capitalize(relativeFormat.format(Math.round(days / 30), "month"));
  return capitalize(relativeFormat.format(Math.round(days / 365), "year"));
}

const weekdayFormat = new Intl.DateTimeFormat("vi-VN", { weekday: "long" });
/** "Thứ Tư, 09/12/2026 · 10:00 – 14:00" (cùng ngày) hoặc có ngày kết thúc nếu khác ngày. */
function eventTimeText(entry: TimelineEntry) {
  const start = new Date(entry.startAt);
  const head = `${capitalize(weekdayFormat.format(start))}, ${dateFormat.format(start)}`;
  if (entry.kind !== "EVENT") return head;
  const startTime = timeFormat.format(start);
  if (!entry.endAt) return `${head} · ${startTime}`;
  const end = new Date(entry.endAt);
  return dayKey(start) === dayKey(end)
    ? `${head} · ${startTime} – ${timeFormat.format(end)}`
    : `${head} · ${startTime} – ${dateFormat.format(end)} ${timeFormat.format(end)}`;
}

type EventStatus = "Sắp diễn ra" | "Đang diễn ra" | "Đã kết thúc";
const statusOf = (entry: TimelineEntry, now: Date): EventStatus => {
  if (new Date(entry.startAt) > now) return "Sắp diễn ra";
  if (entry.endAt && new Date(entry.endAt) <= now) return "Đã kết thúc";
  return "Đang diễn ra";
};
const statusTone: Record<EventStatus, BadgeTone> = {
  "Sắp diễn ra": "accent",
  "Đang diễn ra": "success",
  "Đã kết thúc": "neutral",
};
/** Lọc theo trạng thái (sau mục Tất cả). Ngày sinh, ngày mất là sự kiện cả ngày. */
const statusFilters: Array<[EventStatus, LucideIcon]> = [
  ["Sắp diễn ra", CalendarClock],
  ["Đang diễn ra", CalendarCheck],
  ["Đã kết thúc", CalendarX2],
];

const detailPath = (treeId: string, entry: TimelineEntry) =>
  entry.eventId
    ? `/trees/${treeId}/events/${entry.eventId}`
    : `/trees/${treeId}/persons/${entry.personId}`;

/** Một dòng chọn trong cột lọc: biểu tượng, nhãn, số lượng; đang chọn thì tô nền. */
function FilterRow({
  active,
  onClick,
  Icon,
  iconColor,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  Icon: LucideIcon;
  iconColor?: string;
  label: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 px-2 py-1 text-left text-sm transition-colors ${active ? "bg-neutral-200 font-bold text-ink" : "bg-transparent text-ink-soft hover:bg-surface-hover"}`}
    >
      <span
        className="grid size-6 shrink-0 place-items-center rounded-md bg-white"
        style={iconColor ? { color: iconColor, backgroundColor: `${iconColor}14` } : undefined}
      >
        <Icon size={15} />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined && (
        <span className="shrink-0 text-xs font-normal text-ink-subtle">{count}</span>
      )}
      {active && <Check size={14} className="shrink-0 text-accent-deep" />}
    </button>
  );
}

/** Lịch tháng nhỏ trong cột lọc: chấm màu ở ngày có dấu mốc, bấm một ngày để chỉ xem ngày đó. */
function MiniCalendar({
  entries,
  cursor,
  selectedDate,
  onCursorChange,
  onSelect,
}: {
  entries: TimelineEntry[];
  cursor: Date;
  selectedDate: string;
  onCursorChange: (date: Date) => void;
  onSelect: (key: string) => void;
}) {
  const today = dayKey(new Date());
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const leadingDays = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const days = Array.from(
    { length: Math.ceil((leadingDays + daysInMonth) / 7) * 7 },
    (_, index) => new Date(cursor.getFullYear(), cursor.getMonth(), index - leadingDays + 1),
  );
  const tones = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const entry of entries) {
      const key = dayKey(entry.startAt);
      result.set(key, [...(result.get(key) ?? []), categoryTone[entry.category]]);
    }
    return result;
  }, [entries]);
  const shift = (delta: number) =>
    onCursorChange(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));
  return (
    <section aria-label="Lịch sự kiện">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="m-0 font-display text-base font-semibold">
          Tháng {cursor.getMonth() + 1}/{cursor.getFullYear()}
        </h3>
        <span className="flex items-center">
          <button
            type="button"
            className={iconButtonClass}
            aria-label="Hôm nay"
            title="Hôm nay"
            onClick={() => onCursorChange(new Date())}
          >
            <CalendarCheck size={16} />
          </button>
          <button
            type="button"
            className={iconButtonClass}
            aria-label="Tháng trước"
            title="Tháng trước"
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className={iconButtonClass}
            aria-label="Tháng sau"
            title="Tháng sau"
            onClick={() => shift(1)}
          >
            <ChevronRight size={16} />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-7 text-center text-[0.68rem] font-bold text-ink-subtle">
        {weekdays.map((label) => (
          <span key={label} className="py-1">
            {label}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((date) => {
          const key = dayKey(date);
          const inMonth = date.getMonth() === cursor.getMonth();
          const dayTones = tones.get(key) ?? [];
          const lunar = lunarOf(date);
          const selected = key === selectedDate;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              aria-label={`${dateFormat.format(date)}, ${lunarText(date)}${dayTones.length ? `, ${dayTones.length} dấu mốc` : ""}`}
              onClick={() => onSelect(key)}
              className={`grid min-h-11 cursor-pointer content-start justify-items-center gap-px rounded-md border-0 px-0 pt-1 pb-0.5 transition-colors ${selected ? "bg-brand-800 text-white" : key === today ? "bg-neutral-200 text-ink" : "bg-transparent hover:bg-surface-hover"} ${inMonth || selected ? "" : "opacity-45"}`}
            >
              <span className="text-xs leading-4 font-bold">{date.getDate()}</span>
              <span
                className={`text-[0.58rem] leading-3 ${selected ? "text-white/80" : "text-accent-deep"} ${lunar.day === 1 ? "font-bold" : ""}`}
              >
                {lunar.day === 1 ? `${lunar.day}/${lunar.month}` : lunar.day}
              </span>
              <span className="flex h-1.5 items-center gap-px">
                {dayTones.slice(0, 3).map((tone, index) => (
                  <span
                    key={index}
                    className="size-1 rounded-full"
                    style={{ backgroundColor: selected ? "white" : tone }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Ảnh, video trên bài: lưới kiểu bản tin (1, 2 hoặc 4 ô), ô cuối ghi "+n" nếu còn. Bấm để xem. */
function MediaGrid({
  entry,
  busy,
  onOpen,
}: {
  entry: TimelineEntry;
  busy: boolean;
  onOpen: (assetId: string) => void;
}) {
  const photos = entry.mediaPreview.slice(0, 4);
  const extra = entry.visualCount - photos.length;
  const layout =
    photos.length === 1
      ? "grid-cols-1"
      : photos.length === 2
        ? "grid-cols-2"
        : "grid-cols-2 grid-rows-2";
  return (
    <div
      className={`mt-3 grid aspect-[16/10] gap-0.5 overflow-hidden bg-neutral-150 ${layout} ${busy ? "cursor-wait opacity-80" : ""}`}
    >
      {photos.map((photo, index) => {
        const last = index === photos.length - 1;
        return (
          <button
            key={photo.id}
            type="button"
            disabled={busy}
            onClick={() => onOpen(photo.id)}
            aria-label={
              last && extra > 0
                ? `Xem tư liệu, còn ${extra} ảnh, video khác`
                : photo.kind === "VIDEO"
                  ? "Xem video"
                  : "Xem ảnh"
            }
            className={`relative min-h-0 cursor-pointer overflow-hidden border-0 bg-transparent p-0 disabled:cursor-wait ${photos.length === 3 && index === 0 ? "row-span-2" : ""}`}
          >
            <img
              src={photo.url}
              alt=""
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 hover:scale-[1.02]"
            />
            {photo.kind === "VIDEO" && (
              <span className="absolute top-1/2 left-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white">
                <Play size={20} fill="currentColor" />
              </span>
            )}
            {last && extra > 0 && (
              <span className="absolute inset-0 grid place-items-center bg-black/45 font-display text-2xl font-semibold text-white">
                +{extra}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Tài liệu, liên kết, file riêng tư của sự kiện: danh sách gọn dưới ảnh. Bấm để xem. */
function FileList({
  entry,
  busy,
  onOpen,
}: {
  entry: TimelineEntry;
  busy: boolean;
  onOpen: (assetId: string | null) => void;
}) {
  const files = entry.filePreview;
  const more = entry.mediaCount - entry.visualCount - files.length;
  if (!files.length) return null;
  return (
    <ul className="m-0 mx-4 mt-3 grid list-none gap-1.5 p-0">
      {files.map((file) => {
        const Icon = file.kind === "DOCUMENT" ? documentIcon(file.format) : kindIcon[file.kind];
        const meta = [
          kindLabel[file.kind],
          file.kind !== "LINK" ? file.format?.toUpperCase() : null,
          fileSize(file.bytes),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <li key={file.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpen(file.id)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-border-default bg-surface px-3 py-2 text-left transition-colors hover:bg-surface-hover disabled:cursor-wait"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-neutral-100 text-ink-soft">
                <Icon size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{file.name}</span>
                <span className="block text-xs text-ink-subtle">{meta}</span>
              </span>
              {file.isPrivate && (
                <span title="Riêng tư" aria-label="Riêng tư" className="shrink-0 text-ink-subtle">
                  <Lock size={14} />
                </span>
              )}
            </button>
          </li>
        );
      })}
      {more > 0 && (
        <li>
          <button
            type="button"
            disabled={busy}
            onClick={() => onOpen(null)}
            className="cursor-pointer border-0 bg-transparent px-1 py-0.5 text-sm font-semibold text-accent-deep hover:underline disabled:cursor-wait"
          >
            Xem thêm {more} tư liệu khác
          </button>
        </li>
      )}
    </ul>
  );
}

function PostDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 240 || text.split("\n").length > 3;
  return (
    <div className="mt-1.5 text-sm leading-6 text-ink-soft">
      <p className={`m-0 whitespace-pre-line ${expanded || !long ? "" : "line-clamp-3"}`}>{text}</p>
      {long && (
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-sm font-bold text-accent-deep hover:underline"
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? "Thu gọn" : "Xem thêm"}
        </button>
      )}
    </div>
  );
}

function InfoLine({ Icon, children }: { Icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="m-0 flex items-start gap-2 text-sm text-ink">
      <Icon size={15} className="mt-0.5 shrink-0 text-ink-subtle" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * Chỉ người đã nhận lời: "Bạn, Nguyễn Văn A, Phạm Thị B cùng 4 người khác tham gia",
 * "Nguyễn Văn A và Phạm Thị B tham gia". Chưa ai nhận lời thì không hiện.
 */
function ParticipantsText({ entry, userId }: { entry: TimelineEntry; userId?: string }) {
  const names = [
    ...(entry.myInvitationStatus === "ACCEPTED" ? ["Bạn"] : []),
    ...entry.participants.filter((person) => person.id !== userId).map((person) => person.name),
  ].slice(0, PARTICIPANT_NAMES);
  // Khách chưa có tài khoản: không có tên để hiện.
  if (!names.length) return <>{entry.acceptedCount} người tham gia</>;
  const others = Math.max(0, entry.acceptedCount - names.length);
  return (
    <>
      {names.map((name, index) => (
        <Fragment key={index}>
          {index === 0 ? "" : !others && index === names.length - 1 ? " và " : ", "}
          <strong className="font-semibold">{name}</strong>
        </Fragment>
      ))}
      {others ? ` cùng ${others} người khác` : ""} tham gia
    </>
  );
}

/** Bài sự kiện trên bản tin: người tạo, nội dung, thông tin, tư liệu, cảm xúc, bình luận. */
function EventPost({
  entry,
  treeId,
  now,
  userId,
  respond,
  responding,
  onReact,
  onOpenMedia,
  openingMedia,
  focused,
  readOnly,
}: {
  entry: TimelineEntry;
  treeId: string;
  now: Date;
  /** Người ngoài xem gia phả công khai: chỉ xem, không bày tỏ cảm xúc, bình luận. */
  readOnly: boolean;
  userId?: string;
  respond: (entry: TimelineEntry, accept: boolean) => void;
  responding: boolean;
  onReact: (entry: TimelineEntry, type: ReactionType | null) => void;
  onOpenMedia: (entry: TimelineEntry, assetId: string | null) => void;
  openingMedia: boolean;
  /** Mở từ thông báo bình luận: mở sẵn phần bình luận và tô viền. */
  focused: boolean;
}) {
  const tone = categoryTone[entry.category];
  const Icon = timelineIcon[entry.category];
  const to = detailPath(treeId, entry);
  const status = statusOf(entry, now);
  const start = new Date(entry.startAt);
  const canRespond = entry.myInvitationStatus === "PENDING" && start > now;
  const [commentsOpen, setCommentsOpen] = useState(focused);
  useEffect(() => {
    if (focused) setCommentsOpen(true);
  }, [focused]);
  const open = (assetId: string | null) => onOpenMedia(entry, assetId);
  const hasStats = entry.reactions.total > 0 || entry.commentCount > 0 || entry.mediaCount > 0;
  /** Ngày sinh, ngày mất: tự tạo từ hồ sơ, không có người tổ chức và khách mời. */
  const milestone = entry.kind !== "EVENT";
  const title = milestone ? `${categoryLabel[entry.category]} của ${entry.title}` : entry.title;
  return (
    <article
      className={`${postCardClass} ${focused ? "ring-2 ring-accent" : ""}`}
      aria-label={title}
    >
      <header className="flex items-start gap-3 px-4 pt-4">
        {milestone ? (
          <Avatar
            name={entry.title}
            src={entry.imageUrl}
            gender={entry.personGender ?? undefined}
            deceased={entry.personDeceased}
            size="md"
          />
        ) : (
          <Avatar
            name={entry.createdBy?.name ?? "?"}
            src={entry.createdBy?.avatarUrl}
            size="md"
          />
        )}
        <div className="min-w-0 flex-1">
          {milestone ? (
            <p className="m-0 text-sm leading-5 text-ink-soft">
              <Link
                to={`/trees/${treeId}/persons/${entry.personId}`}
                className="font-bold text-ink no-underline hover:text-accent-deep hover:underline"
              >
                {entry.title}
              </Link>
            </p>
          ) : (
            <p className="m-0 text-sm leading-5 text-ink-soft">
              <strong className="text-ink">{entry.createdBy?.name ?? "Thành viên"}</strong> đã
              tạo một sự kiện
            </p>
          )}
          <p className="m-0 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-subtle">
            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: tone }}>
              <Icon size={12} /> {categoryLabel[entry.category]}
            </span>
            · <span title={dateFormat.format(start)}>{relativeDay(entry.startAt, now)}</span>
          </p>
        </div>
        <Badge tone={statusTone[status]}>{status}</Badge>
      </header>
      <div className="px-4 pt-3">
        <h3 className="m-0 font-display text-lg leading-snug font-semibold break-words">
          <Link to={to} className="text-ink no-underline hover:text-accent-deep hover:underline">
            {title}
          </Link>
        </h3>
        {entry.description && <PostDescription text={entry.description} />}
        <div className="mt-3 grid gap-1.5 rounded-lg bg-neutral-50 p-3">
          <InfoLine Icon={CalendarClock}>{eventTimeText(entry)}</InfoLine>
          <InfoLine Icon={MoonStar}>{lunarText(start)}</InfoLine>
          {entry.location && (
            <InfoLine Icon={MapPin}>
              <a
                href={googleMapsSearchUrl(entry.location)}
                target="_blank"
                rel="noreferrer"
                className="text-ink no-underline hover:text-accent-deep hover:underline"
              >
                {entry.location}
              </a>
            </InfoLine>
          )}
          {!milestone && (entry.acceptedCount > 0 || canRespond) && (
          <InfoLine Icon={Users}>
            {entry.acceptedCount > 0 && <ParticipantsText entry={entry} userId={userId} />}
            {canRespond && (
              <div
                className={`flex flex-wrap items-center gap-2 ${entry.acceptedCount > 0 ? "mt-2" : ""}`}
              >
                <span className="text-ink-soft">Bạn được mời tham gia.</span>
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={responding}
                  onClick={() => respond(entry, true)}
                >
                  <CircleCheck size={15} /> Chấp nhận
                </button>
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={responding}
                  onClick={() => respond(entry, false)}
                >
                  <CircleX size={15} /> Từ chối
                </button>
              </div>
            )}
          </InfoLine>
          )}
        </div>
      </div>
      {entry.mediaPreview.length > 0 ? (
        <MediaGrid entry={entry} busy={openingMedia} onOpen={open} />
      ) : (
        // Ảnh bìa của sự kiện; ngày sinh, ngày mất chỉ có ảnh đại diện (đã ở đầu bài).
        !milestone &&
        entry.imageUrl && (
          <Link to={to} className="mt-3 block aspect-[2/1] overflow-hidden bg-neutral-150">
            <img src={entry.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
          </Link>
        )
      )}
      <FileList entry={entry} busy={openingMedia} onOpen={open} />
      {hasStats ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2 text-xs text-ink-subtle">
          <ReactionCounts
            summary={entry.reactions}
            {...(entry.eventId ? { source: { treeId, eventId: entry.eventId } } : {})}
          />
          <span className="ml-auto flex items-center gap-3">
            {entry.commentCount > 0 && (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-xs text-ink-subtle hover:underline"
                onClick={() => setCommentsOpen((current) => !current)}
              >
                {entry.commentCount} bình luận
              </button>
            )}
            {entry.mediaCount > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Images size={14} /> {entry.mediaCount} tư liệu
              </span>
            )}
          </span>
        </div>
      ) : (
        <div className="h-3" />
      )}
      <footer className="mx-4 flex flex-wrap items-center gap-1 border-t border-border-default py-1">
        {!readOnly && (
          <ReactionButton mine={entry.reactions.mine} onChange={(type) => onReact(entry, type)} />
        )}
        <button
          type="button"
          className={postActionClass}
          aria-expanded={commentsOpen}
          onClick={() => setCommentsOpen((current) => !current)}
        >
          <MessageCircle size={16} /> Bình luận
        </button>
        <Link to={to} className={postActionClass}>
          <CalendarDays size={16} /> Xem chi tiết
        </Link>
      </footer>
      {commentsOpen && entry.eventId && (
        <EventComments treeId={treeId} eventId={entry.eventId} readOnly={readOnly} />
      )}
    </article>
  );
}

type ViewerState = { eventId: string; assets: ArchiveAsset[]; index: number };

export function TimelinePage() {
  const { treeId = "" } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const notice = useNotifications();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [now] = useState(() => new Date());
  const [search, setSearch] = useState("");
  /** Trạng thái đang lọc, rỗng là tất cả. */
  const [scope, setScope] = useState<EventStatus | "">("");
  const [invitedOnly, setInvitedOnly] = useState(false);
  /** Id người tạo, rỗng là mọi người. */
  const [creator, setCreator] = useState("");
  /** Rỗng là xem mọi danh mục. */
  const [categories, setCategories] = useState<VisibleCategory[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(() => now);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [jump, setJump] = useState<{ index: number; seq: number } | null>(null);
  const [focusedPost, setFocusedPost] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [openingMedia, setOpeningMedia] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLElement>(null);
  const query = useQuery({
    queryKey: ["timeline", treeId],
    queryFn: () => getTimeline(treeId),
    enabled: Boolean(treeId),
  });
  const respond = useMutation({
    mutationFn: ({ entry, accept }: { entry: TimelineEntry; accept: boolean }) =>
      accept
        ? acceptEventInvitation(treeId, entry.eventId!)
        : declineEventInvitation(treeId, entry.eventId!),
    onSuccess: async (_, { accept }) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["timeline", treeId] }),
        client.invalidateQueries({ queryKey: ["app-notifications"] }),
      ]);
      notice.toast(
        accept ? "Bạn đã chấp nhận tham gia sự kiện" : "Bạn đã từ chối lời mời tham gia sự kiện",
        "success",
      );
    },
    onError: (error) => notice.alert("Không thể trả lời lời mời", errorText(error)),
  });
  const react = useMutation({
    mutationFn: ({ entry, type }: { entry: TimelineEntry; type: ReactionType | null }) =>
      setEventReaction(treeId, entry.eventId!, type),
    // Đổi ngay trên giao diện, máy chủ trả về thì lấy số chính xác.
    onMutate: ({ entry, type }) =>
      patchTimelineEvent(client, treeId, entry.eventId!, () => ({
        reactions: applyReaction(entry.reactions, type),
      })),
    onSuccess: (reactions, { entry }) =>
      patchTimelineEvent(client, treeId, entry.eventId!, () => ({ reactions })),
    onError: (error, { entry }) => {
      patchTimelineEvent(client, treeId, entry.eventId!, () => ({ reactions: entry.reactions }));
      notice.alert("Không thể bày tỏ cảm xúc", errorText(error));
    },
  });

  const mediaKey = (eventId: string) => ["archive", treeId, "event-media", eventId];
  /** Mở trình xem tư liệu của sự kiện ngay trên dòng thời gian (không chuyển trang). */
  const openMedia = async (entry: TimelineEntry, assetId: string | null) => {
    const eventId = entry.eventId;
    if (!eventId || openingMedia) return;
    setOpeningMedia(eventId);
    try {
      const data = await client.fetchQuery({
        queryKey: mediaKey(eventId),
        queryFn: () => getArchive(treeId, { eventId, source: "EVENT", sort: "newest", limit: 100 }),
        staleTime: 30_000,
      });
      // Cùng thứ tự với trang sự kiện: ảnh, video rồi tới tài liệu.
      const visuals = data.assets.filter(isVisual);
      const assets = [...visuals, ...data.assets.filter((asset) => !isVisual(asset))];
      if (!assets.length) return;
      const found = assetId ? assets.findIndex((asset) => asset.id === assetId) : -1;
      const index =
        found >= 0
          ? found
          : assetId
            ? 0
            : Math.min(assets.length - 1, visuals.length + entry.filePreview.length);
      setViewer({ eventId, assets, index });
    } catch (error) {
      notice.alert("Không thể mở tư liệu", errorText(error));
    } finally {
      setOpeningMedia(null);
    }
  };

  const entries = useMemo(() => query.data?.entries ?? [], [query.data]);
  const counts = useMemo(() => {
    const result = new Map<VisibleCategory, number>();
    for (const entry of entries) result.set(entry.category, (result.get(entry.category) ?? 0) + 1);
    return result;
  }, [entries]);
  const nowIso = now.toISOString();
  const invitedCount = entries.filter((entry) => entry.myInvitationStatus).length;
  /** Người tạo sự kiện: mình trước, còn lại theo tên. */
  const creators = useMemo(() => {
    const result = new Map<
      string,
      NonNullable<TimelineEntry["createdBy"]> & { count: number }
    >();
    for (const entry of entries) {
      if (!entry.createdBy) continue;
      const current = result.get(entry.createdBy.id);
      if (current) current.count += 1;
      else result.set(entry.createdBy.id, { ...entry.createdBy, count: 1 });
    }
    return [...result.values()].sort((left, right) =>
      left.id === user?.id
        ? -1
        : right.id === user?.id
          ? 1
          : left.name.localeCompare(right.name, "vi"),
    );
  }, [entries, user?.id]);

  /** Mọi bộ lọc trừ ngày đã chọn: dùng cho chấm trên lịch nhỏ. */
  const filtered = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase("vi");
    return entries.filter(
      (entry) =>
        (!categories.length || categories.includes(entry.category)) &&
        (!scope || statusOf(entry, now) === scope) &&
        (!invitedOnly || entry.myInvitationStatus !== null) &&
        (!creator || entry.createdBy?.id === creator) &&
        (!keyword ||
          `${entry.title} ${entry.description ?? ""} ${entry.location ?? ""} ${entry.createdBy?.name ?? ""}`
            .toLocaleLowerCase("vi")
            .includes(keyword)),
    );
  }, [entries, categories, scope, invitedOnly, creator, search, now]);
  const statusCounts = useMemo(() => {
    const result = new Map<EventStatus, number>();
    for (const entry of entries) {
      const status = statusOf(entry, now);
      result.set(status, (result.get(status) ?? 0) + 1);
    }
    return result;
  }, [entries, now]);

  /** Bản tin theo thời gian, mới nhất trên cùng (sắp diễn ra rồi tới đã diễn ra), như thanh trượt ngày. */
  const feed = useMemo(() => {
    const onDay = selectedDate
      ? filtered.filter((entry) => dayKey(entry.startAt) === selectedDate)
      : filtered;
    return [...onDay].sort((left, right) => right.startAt.localeCompare(left.startAt));
  }, [filtered, selectedDate]);
  const feedDates = useMemo(() => feed.map((entry) => entry.startAt), [feed]);
  const total = feed.length;
  /** Bài đầu tiên đã bắt đầu: vạch "hôm nay" trên thanh trượt ngày. */
  const firstPast = feed.findIndex((entry) => entry.startAt <= nowIso);
  const shown = feed.slice(0, visible);

  // Lọc lại thì bắt đầu từ đầu bản tin.
  useEffect(
    () => setVisible(PAGE_SIZE),
    [search, categories, scope, invitedOnly, creator, selectedDate],
  );
  // Cuộn tới cuối thì hiện thêm bài.
  useEffect(() => {
    const element = sentinel.current;
    if (!element || visible >= total) return;
    const observer = new IntersectionObserver(
      (items) => {
        if (items.some((item) => item.isIntersecting))
          setVisible((current) => current + PAGE_SIZE);
      },
      { rootMargin: "600px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible, total]);

  /** Nhảy tới bài thứ `index` (thanh trượt ngày, thông báo): tải đủ bài rồi cuộn tới. */
  const jumpTo = useCallback((index: number) => {
    setVisible((current) => Math.max(current, index + PAGE_SIZE));
    setJump((current) => ({ index, seq: (current?.seq ?? 0) + 1 }));
  }, []);
  useLayoutEffect(() => {
    if (!jump) return;
    if (jump.index === 0) {
      window.scrollTo({ top: 0 });
      return;
    }
    feedRef.current
      ?.querySelector<HTMLElement>(`[data-post-index="${jump.index}"]`)
      ?.scrollIntoView({ block: "start" });
  }, [jump]);

  // Viền nổi bật tắt sau vài giây; phần bình luận vẫn mở.
  useEffect(() => {
    if (!focusedPost) return;
    const timer = setTimeout(() => setFocusedPost(null), 4000);
    return () => clearTimeout(timer);
  }, [focusedPost]);
  // Mở từ thông báo bình luận (?post=<eventId>): cuộn tới bài và mở phần bình luận.
  const postParam = searchParams.get("post");
  useEffect(() => {
    if (!postParam || !query.data) return;
    const index = feed.findIndex((entry) => entry.eventId === postParam);
    if (index >= 0) {
      jumpTo(index);
      setFocusedPost(postParam);
    } else notice.toast("Không tìm thấy sự kiện trên dòng thời gian", "info");
    setSearchParams(
      (params) => {
        params.delete("post");
        return params;
      },
      { replace: true },
    );
    // Chỉ chạy khi có tham số mới và dữ liệu đã tải.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postParam, query.data]);

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (categories.length ? 1 : 0) +
    (scope ? 1 : 0) +
    (invitedOnly ? 1 : 0) +
    (creator ? 1 : 0) +
    (selectedDate ? 1 : 0);
  const resetFilters = () => {
    setSearch("");
    setCategories([]);
    setScope("");
    setInvitedOnly(false);
    setCreator("");
    setSelectedDate("");
  };
  const toggleCategory = (key: VisibleCategory) =>
    setCategories((current) => {
      const next = current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key];
      return next.length === allCategories.length ? [] : next;
    });

  // Mọi dấu mốc (kể cả ngày sinh, ngày mất) đều là sự kiện: cảm xúc, bình luận, tư liệu, trang chi tiết.
  const renderPost = (entry: TimelineEntry) => (
    <EventPost
      entry={entry}
      treeId={treeId}
      now={now}
      userId={user?.id}
      respond={(target, accept) => respond.mutate({ entry: target, accept })}
      responding={respond.isPending}
      onReact={(target, type) => react.mutate({ entry: target, type })}
      onOpenMedia={(target, assetId) => void openMedia(target, assetId)}
      openingMedia={openingMedia === entry.eventId}
      focused={focusedPost === entry.eventId}
      readOnly={Boolean(query.data?.tree.publicView)}
    />
  );

  const filterPanel = (
    <div className="grid gap-4">
      <label className="relative block">
        <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle" />
        <input
          type="search"
          className={`${formInputClass} min-h-9 py-1.5 pl-9 text-sm`}
          aria-label="Tìm kiếm sự kiện"
          value={search}
          onChange={(input) => setSearch(input.target.value)}
          placeholder="Tên sự kiện, thành viên, địa điểm…"
        />
      </label>
      <section>
        <h3 className={sectionTitleClass}>Thời gian</h3>
        <FilterRow
          active={!scope}
          onClick={() => setScope("")}
          Icon={CalendarDays}
          label="Tất cả"
          count={entries.length}
        />
        {statusFilters.map(([status, Icon]) => (
          <FilterRow
            key={status}
            active={scope === status}
            onClick={() => setScope(scope === status ? "" : status)}
            Icon={Icon}
            label={status}
            count={statusCounts.get(status) ?? 0}
          />
        ))}
      </section>
      {invitedCount > 0 && (
        <section>
          <h3 className={sectionTitleClass}>Của tôi</h3>
          <FilterRow
            active={invitedOnly}
            onClick={() => setInvitedOnly((current) => !current)}
            Icon={Users}
            label="Tôi được mời"
            count={invitedCount}
          />
        </section>
      )}
      {creators.length > 0 && (
        <section>
          <h3 className={sectionTitleClass}>Người tạo</h3>
          <Select<string>
            size="sm"
            label="Lọc theo người tạo"
            value={creator}
            onChange={setCreator}
            options={[
              {
                value: "",
                label: "Tất cả",
                description: `${creators.reduce((sum, item) => sum + item.count, 0)} sự kiện`,
                icon: UsersRound,
              },
              ...creators.map((item) => ({
                value: item.id,
                label: item.id === user?.id ? `${item.name} (Tôi)` : item.name,
                description: `${item.count} sự kiện`,
                avatar: { name: item.name, src: item.avatarUrl },
                code: item.code,
              })),
            ]}
          />
        </section>
      )}
      <section aria-label="Danh mục">
        <h3 className={sectionTitleClass}>Danh mục</h3>
        <FilterRow
          active={!categories.length}
          onClick={() => setCategories([])}
          Icon={LayoutGrid}
          label="Tất cả"
          count={entries.length}
        />
        {allCategories.map(([key, label]) => (
          <FilterRow
            key={key}
            active={categories.includes(key)}
            onClick={() => toggleCategory(key)}
            Icon={timelineIcon[key]}
            iconColor={categoryTone[key]}
            label={label}
            count={counts.get(key) ?? 0}
          />
        ))}
      </section>
      <MiniCalendar
        entries={filtered}
        cursor={calendarMonth}
        selectedDate={selectedDate}
        onCursorChange={setCalendarMonth}
        onSelect={(key) => setSelectedDate((current) => (current === key ? "" : key))}
      />
    </div>
  );

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page text-ink">
      <PageBreadcrumbBar
        items={[
          { label: query.data?.tree.name ?? "Gia phả", to: `/trees/${treeId}/overview` },
          { label: "Dòng thời gian" },
        ]}
        headerClassName={pageHeaderClass}
      >
        {query.data?.canCreateEvent && (
          <button
            className={compactPrimaryButtonClass}
            type="button"
            onClick={() => navigate(`/trees/${treeId}/events/new`)}
          >
            <Plus size={16} />
            <span className="whitespace-nowrap max-sm:sr-only">Thêm sự kiện</span>
          </button>
        )}
      </PageBreadcrumbBar>
      {/* Không có lề hai bên: cột lọc sát trái, thanh trượt ngày sát phải. */}
      <div className="grid items-start lg:grid-cols-[19rem_minmax(0,1fr)_3.5rem]">
        <aside
          className="border-b border-border-default bg-surface p-4 lg:sticky lg:top-[calc(var(--app-header-h)+4rem)] lg:h-[calc(100dvh-var(--app-header-h)-4rem)] lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:border-b-0"
          aria-label="Bộ lọc dòng thời gian"
        >
          <div className="flex items-center justify-between gap-2 lg:mb-4">
            <h2 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
              <SlidersHorizontal size={18} className="text-accent-deep" /> Bộ lọc
            </h2>
            <span className="flex items-center gap-2">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-sm font-semibold text-accent-deep"
                  onClick={resetFilters}
                >
                  <X size={14} /> Bỏ lọc ({activeFilterCount})
                </button>
              )}
              <button
                type="button"
                className={`${compactSecondaryButtonClass} lg:hidden`}
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((current) => !current)}
              >
                {filtersOpen ? "Ẩn" : "Hiện"}
              </button>
            </span>
          </div>
          <div className={`${filtersOpen ? "mt-4" : "max-lg:hidden"}`}>{filterPanel}</div>
        </aside>

        <section
          ref={feedRef}
          className="mx-auto grid w-full max-w-[44rem] min-w-0 gap-4 py-5 sm:px-4 lg:px-6"
          aria-label="Bản tin sự kiện"
        >
          <div className="min-w-0 max-sm:px-4">
            <PageHeading title="Dòng thời gian" className="mb-0" />
          </div>

          {query.data?.canCreateEvent && (
            <div className={`${postCardClass} flex items-center gap-3 p-3`}>
              <Avatar name={user?.name ?? "?"} src={user?.avatarUrl} size="md" />
              <button
                type="button"
                className="min-h-10 flex-1 cursor-pointer rounded-full border border-border-default bg-neutral-50 px-4 text-left text-sm text-ink-subtle transition-colors hover:bg-neutral-150"
                onClick={() => navigate(`/trees/${treeId}/events/new`)}
              >
                Tổ chức một sự kiện cho dòng họ: giỗ, họp mặt, cưới hỏi…
              </button>
            </div>
          )}

          {selectedDate && (
            <p className="m-0 flex flex-wrap items-center gap-2 border border-border-default bg-brand-50 px-3 py-2 text-sm sm:rounded-xl">
              <CalendarDays size={16} className="shrink-0 text-brand-800" />
              Đang xem ngày {dateFormat.format(new Date(`${selectedDate}T00:00:00`))} (
              {lunarText(new Date(`${selectedDate}T00:00:00`))})
              <button
                type="button"
                className="ml-auto inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-sm font-semibold text-accent-deep"
                onClick={() => setSelectedDate("")}
              >
                <X size={14} /> Xem mọi ngày
              </button>
            </p>
          )}

          {query.isLoading &&
            Array.from({ length: 3 }, (_, index) => (
              <div
                key={index}
                className="h-56 animate-[skeleton-pulse_1.2s_infinite_alternate] bg-surface-raised sm:rounded-card"
              />
            ))}
          {query.isError && (
            <section className={`${postCardClass} grid justify-items-center gap-3 p-6 text-center`}>
              <p className="m-0 text-[#8d3d32]">Không thể tải dòng thời gian.</p>
              <button
                type="button"
                className={compactSecondaryButtonClass}
                onClick={() => query.refetch()}
              >
                Thử lại
              </button>
            </section>
          )}
          {query.data && !total && (
            <EmptyList Icon={entries.length ? SearchX : CalendarX2} className="bg-surface">
              {entries.length
                ? selectedDate
                  ? "Ngày này không có dấu mốc nào phù hợp."
                  : "Không có dấu mốc phù hợp với bộ lọc."
                : "Chưa có dấu mốc nào. Ngày sinh, ngày mất trong hồ sơ và các sự kiện sẽ hiện ở đây."}
            </EmptyList>
          )}
          {shown.map((entry, index) => (
            <Fragment key={entry.id}>
              <div
                data-post-index={index}
                className="min-w-0 scroll-mt-[calc(var(--app-header-h)+5rem)]"
              >
                {renderPost(entry)}
              </div>
            </Fragment>
          ))}
          {visible < total && (
            <div ref={sentinel} className="grid justify-items-center py-2">
              <button
                type="button"
                className={compactSecondaryButtonClass}
                onClick={() => setVisible((current) => current + PAGE_SIZE)}
              >
                Xem thêm
              </button>
            </div>
          )}
          {query.data && total > 0 && visible >= total && (
            <p className="m-0 py-2 text-center text-xs text-ink-subtle">Đã hết dấu mốc.</p>
          )}
        </section>

        <DateScrubber
          dates={feedDates}
          todayIndex={firstPast === -1 ? null : firstPast}
          container={feedRef}
          onJump={jumpTo}
          className="sticky top-[calc(var(--app-header-h)+4rem)] h-[calc(100dvh-var(--app-header-h)-4rem)] py-6 max-lg:hidden"
        />
      </div>

      {viewer && viewer.assets[viewer.index] && (
        <AssetViewer
          assets={viewer.assets}
          index={viewer.index}
          onIndexChange={(index) => setViewer((current) => current && { ...current, index })}
          onClose={() => setViewer(null)}
          place={{ treeId }}
          treeId={treeId}
          allowEdit={false}
          onChanged={(asset) =>
            setViewer(
              (current) =>
                current && {
                  ...current,
                  assets: current.assets.map((item) => (item.id === asset.id ? asset : item)),
                },
            )
          }
          onDeleted={(assetId) => {
            void client.invalidateQueries({ queryKey: ["timeline", treeId] });
            void client.invalidateQueries({ queryKey: mediaKey(viewer.eventId) });
            setViewer((current) => {
              if (!current) return current;
              const assets = current.assets.filter((item) => item.id !== assetId);
              return assets.length
                ? { ...current, assets, index: Math.min(current.index, assets.length - 1) }
                : null;
            });
          }}
        />
      )}
    </main>
  );
}
