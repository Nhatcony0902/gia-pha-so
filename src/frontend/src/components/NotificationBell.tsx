import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import {
  getNotifications,
  readAllNotifications,
  readNotification,
} from "../features/events/api";
import { notificationCategoryLabel } from "@family-tree/shared-types/notifications";
import { formFieldClass } from "../lib/ui-classes";

const relativeTime = (value: string) => {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("vi-VN", { numeric: "auto" });
  if (Math.abs(seconds) < 60) return formatter.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
};

const fullDateTime = (value: string) => {
  const date = new Date(value);
  const pad = (part: number) => part.toString().padStart(2, "0");

  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * placement "below": bảng mở xuống dưới (thanh trên). "side": mở sang phải, đáy ngang nút (chân sidebar).
 * variant "icon": nút tròn chỉ có chuông. "item": một mục menu (chuông + "Thông báo") cho sidebar mở rộng.
 */
export function NotificationBell({
  placement = "below",
  variant = "icon",
}: {
  placement?: "below" | "side";
  variant?: "icon" | "item";
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["app-notifications"],
    queryFn: getNotifications,
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });
  const read = useMutation({
    mutationFn: readNotification,
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["app-notifications"] }),
  });
  const readAll = useMutation({
    mutationFn: readAllNotifications,
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["app-notifications"] }),
  });
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) =>
      event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return [...(query.data?.notifications ?? [])]
      .filter(
        (item) =>
          !keyword ||
          `${item.title} ${item.message} ${item.type} ${item.sourceName}`
            .toLowerCase()
            .includes(keyword),
      )
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }, [query.data, search]);
  if (!user) return null;
  const unread = query.data?.unreadCount ?? 0;
  const toggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) void query.refetch();
  };
  const ariaLabel = `Thông báo${unread ? `, ${unread} chưa đọc` : ""}`;
  return (
    <div ref={panelRef} className={`relative ${variant === "item" ? "w-full" : "shrink-0"}`}>
      {variant === "item" ? (
        <button
          type="button"
          className={`flex h-10 w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-3 text-left text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-focus ${open ? "bg-neutral-200 text-ink" : "bg-transparent text-ink-muted hover:bg-surface-hover hover:text-ink"}`}
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={toggle}
        >
          <Bell size={17} className="shrink-0" />
          <span className="flex-1">Thông báo</span>
          {unread > 0 && (
            <span className="grid min-w-5 place-items-center rounded-full bg-accent-deep px-1.5 py-px text-[0.68rem] font-bold text-white">
              {Math.min(unread, 99)}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          className="relative grid size-9 cursor-pointer place-items-center rounded-full border border-border-control bg-white text-ink-soft transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-focus"
          aria-label={ariaLabel}
          title="Thông báo"
          aria-expanded={open}
          onClick={toggle}
        >
          <Bell size={17} />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 grid min-w-4.5 place-items-center rounded-full border-2 border-white bg-accent-deep px-1 text-[0.58rem] font-extrabold text-white">
              {Math.min(unread, 99)}
            </span>
          )}
        </button>
      )}
      {open && (
        <section className={`absolute z-60 overflow-hidden ${placement === "side" ? "bottom-0 left-[calc(100%+0.75rem)] w-[min(30rem,calc(100vw-var(--app-sidebar-w)-1.5rem))]" : "top-[calc(100%+0.65rem)] right-0 w-[min(30rem,calc(100vw-1.5rem))]"} rounded-xl border border-neutral-450 bg-surface-soft text-ink shadow-[0_12px_30px_rgba(24,55,47,0.16)]`}>
          <header className="flex items-center justify-between border-b border-border-default px-4 py-3">
            <h2 className="m-0 font-display text-xl font-semibold">
              Thông báo ({query.data?.notifications.length ?? 0})
            </h2>
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-sm font-bold text-accent-deep disabled:opacity-50"
              disabled={!query.data?.unreadCount || readAll.isPending}
              onClick={() => readAll.mutate()}
            >
              <CheckCheck size={15} /> Đọc tất cả
            </button>
          </header>
          <div className="grid gap-2 border-b border-border-default bg-neutral-100 p-2.5">
            <label className="relative">
              <Search
                className="absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-subtle"
                size={13}
              />
              <input
                className={`${formFieldClass} py-2 pl-9 text-sm`}
                value={search}
                onChange={(input) => setSearch(input.target.value)}
                placeholder="Tìm thông báo…"
              />
            </label>
          </div>
          <div className="max-h-[26rem] overflow-y-auto">
            {query.isLoading && (
              <p className="p-4 text-center text-sm text-ink-muted">
                Đang tải thông báo…
              </p>
            )}
            {query.isError && (
              <div className="grid justify-items-center gap-2 p-4 text-center text-sm text-ink-muted" role="alert">
                <p className="m-0">Không tải được thông báo.</p>
                <button
                  type="button"
                  className="cursor-pointer border-0 bg-transparent text-sm font-bold text-accent-deep"
                  onClick={() => void query.refetch()}
                >
                  Thử lại
                </button>
              </div>
            )}
            {!query.isLoading && !query.isError && !filtered.length && (
              <p className="p-6 text-center text-sm text-ink-muted">
                Không có thông báo phù hợp.
              </p>
            )}
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`flex w-full cursor-pointer gap-3 border-0 border-b border-border-default px-4 py-3 text-left transition-colors last:border-b-0 ${item.readAt ? "bg-white hover:bg-neutral-50 focus-visible:bg-neutral-50" : "bg-brand-50 hover:bg-brand-100 focus-visible:bg-brand-100"}`}
                onClick={() => {
                  if (!item.readAt) read.mutate(item.id);
                  setOpen(false);
                  if (item.actionUrl) navigate(item.actionUrl);
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="mb-0.5 block text-xs font-bold text-accent-deep">
                    {notificationCategoryLabel[item.category] ?? notificationCategoryLabel.SYSTEM}
                  </span>
                  <strong className="block truncate text-sm">
                    {item.title}
                  </strong>
                  {item.message && (
                    <span className="mt-1 block line-clamp-2 text-xs leading-5 text-ink-muted">
                      {item.message}
                    </span>
                  )}
                  <span className="mt-1 block text-xs text-ink-subtle">
                    {item.sourceName} ·{" "}
                    <time
                      dateTime={item.createdAt}
                      title={fullDateTime(item.createdAt)}
                    >
                      {relativeTime(item.createdAt)}
                    </time>
                  </span>
                </span>
                {!item.readAt && (
                  <span
                    className="size-2.5 shrink-0 self-center rounded-full bg-[#c8862f]"
                    aria-label="Chưa đọc"
                  />
                )}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
