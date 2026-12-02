import type { ChatConversationSummary } from "@family-tree/shared-types";
import {
  Check,
  LoaderCircle,
  MessageSquarePlus,
  MessagesSquare,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { ApiError } from "../../lib/api/client";
import {
  deleteAllConversations,
  deleteConversation,
  listConversations,
  renameConversation,
} from "./api";
import { groupConversations } from "./chat-format";

export const conversationsKey = (treeId: string) =>
  ["chat-conversations", treeId] as const;

const iconButtonClass =
  "grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-muted hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45";

const errorText = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;

/** Giờ nếu là hôm nay, không thì ngày/tháng. */
function shortTime(iso: string, now = new Date()) {
  const date = new Date(iso);
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

/**
 * Danh sách cuộc trò chuyện của mình trong gia phả (Task 7): nhóm theo thời gian, đổi tên, xóa,
 * xóa tất cả. Tự tải và cập nhật danh sách; trang chat chỉ lo mở cuộc được chọn.
 */
export function ConversationList({
  treeId,
  activeId,
  busy,
  onSelect,
  onNew,
  onActiveRemoved,
}: {
  treeId: string;
  activeId: string | null;
  /** Đang trả lời: không đổi cuộc, không xóa cuộc đang mở. */
  busy: boolean;
  onSelect: (conversationId: string) => void;
  onNew: () => void;
  /** Cuộc đang mở vừa bị xóa (một mình nó hoặc xóa tất cả). */
  onActiveRemoved: () => void;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const list = useQuery({
    queryKey: conversationsKey(treeId),
    queryFn: () => listConversations(treeId),
  });
  const refresh = () =>
    client.invalidateQueries({ queryKey: conversationsKey(treeId) });

  const rename = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      renameConversation(treeId, id, title),
    onSuccess: () => {
      setEditingId(null);
      void refresh();
    },
    onError: (error) =>
      notice.toast(errorText(error, "Không đổi được tên. Bạn thử lại nhé."), "error"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteConversation(treeId, id),
    onSuccess: (_, id) => {
      if (id === activeId) onActiveRemoved();
      notice.toast("Đã xóa cuộc trò chuyện", "success");
      void refresh();
    },
    onError: (error) =>
      notice.toast(errorText(error, "Không xóa được. Bạn thử lại nhé."), "error"),
  });
  const removeAll = useMutation({
    mutationFn: () => deleteAllConversations(treeId),
    onSuccess: ({ deleted }) => {
      onActiveRemoved();
      notice.toast(`Đã xóa ${deleted} cuộc trò chuyện`, "success");
      void refresh();
    },
    onError: (error) =>
      notice.toast(errorText(error, "Không xóa được. Bạn thử lại nhé."), "error"),
  });

  const startRename = (conversation: ChatConversationSummary) => {
    setEditingId(conversation.id);
    setDraftTitle(conversation.title);
  };
  const saveRename = () => {
    const title = draftTitle.trim();
    if (!editingId || !title) return;
    rename.mutate({ id: editingId, title });
  };
  const onRenameKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      saveRename();
    } else if (event.key === "Escape") setEditingId(null);
  };
  const confirmRemove = async (conversation: ChatConversationSummary) => {
    const ok = await notice.confirm(
      "Xóa cuộc trò chuyện?",
      `“${conversation.title}” và mọi tin nhắn trong đó sẽ bị xóa, không khôi phục được.`,
      { confirm: "Xóa" },
    );
    if (ok) remove.mutate(conversation.id);
  };
  const confirmRemoveAll = async () => {
    const ok = await notice.confirm(
      "Xóa tất cả cuộc trò chuyện?",
      "Mọi cuộc trò chuyện của bạn với trợ lý trong gia phả này sẽ bị xóa, không khôi phục được. Lượt hỏi hôm nay không được tính lại.",
      { confirm: "Xóa tất cả" },
    );
    if (ok) removeAll.mutate();
  };

  const conversations = list.data?.conversations ?? [];
  const groups = groupConversations(conversations);

  return (
    <nav aria-label="Các cuộc trò chuyện" className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border-default p-3">
        <button
          type="button"
          onClick={onNew}
          disabled={busy}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-accent bg-accent px-3 py-2 text-sm font-bold text-on-accent hover:not-disabled:bg-[#e6bd77] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <MessageSquarePlus size={16} /> Cuộc trò chuyện mới
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {list.isLoading ? (
          <p className="m-0 inline-flex w-full items-center justify-center gap-2 py-6 text-sm text-ink-muted">
            <LoaderCircle size={15} className="animate-spin" /> Đang tải…
          </p>
        ) : list.isError ? (
          <div className="grid gap-2 px-2 py-4 text-sm text-ink-muted">
            <p className="m-0">{errorText(list.error, "Không tải được danh sách.")}</p>
            <button
              type="button"
              onClick={() => void list.refetch()}
              className="w-fit cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline"
            >
              Thử lại
            </button>
          </div>
        ) : groups.length === 0 ? (
          <p className="m-0 grid justify-items-center gap-2 px-3 py-8 text-center text-sm text-ink-muted">
            <MessagesSquare size={22} className="text-ink-subtle" />
            Chưa có cuộc trò chuyện nào. Câu hỏi đầu tiên sẽ tạo một cuộc mới.
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.label} className="mb-3">
              <h2 className="m-0 px-2 pt-1 pb-1.5 text-xs font-bold tracking-wide text-ink-label uppercase">
                {group.label}
              </h2>
              <ul className="m-0 grid list-none gap-0.5 p-0">
                {group.items.map((conversation) => {
                  const active = conversation.id === activeId;
                  if (editingId === conversation.id)
                    return (
                      <li key={conversation.id} className="flex items-center gap-1 rounded-lg bg-surface-hover p-1">
                        <input
                          autoFocus
                          value={draftTitle}
                          maxLength={100}
                          onChange={(event) => setDraftTitle(event.target.value)}
                          onKeyDown={onRenameKey}
                          aria-label="Tên cuộc trò chuyện"
                          className="min-w-0 flex-1 rounded-md border border-focus bg-white px-2 py-1 text-sm text-ink outline-none"
                        />
                        <button
                          type="button"
                          className={iconButtonClass}
                          onClick={saveRename}
                          disabled={!draftTitle.trim() || rename.isPending}
                          aria-label="Lưu tên"
                          title="Lưu (Enter)"
                        >
                          {rename.isPending ? (
                            <LoaderCircle size={14} className="animate-spin" />
                          ) : (
                            <Check size={15} />
                          )}
                        </button>
                        <button
                          type="button"
                          className={iconButtonClass}
                          onClick={() => setEditingId(null)}
                          aria-label="Hủy đổi tên"
                          title="Hủy (Esc)"
                        >
                          <X size={15} />
                        </button>
                      </li>
                    );
                  return (
                    <li
                      key={conversation.id}
                      className={`group flex items-center gap-0.5 rounded-lg pr-1 ${active ? "bg-[#f6ead3]" : "hover:bg-surface-hover"}`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelect(conversation.id)}
                        disabled={busy && !active}
                        aria-current={active ? "true" : undefined}
                        title={conversation.title}
                        className="grid min-w-0 flex-1 cursor-pointer gap-0.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span className={`truncate text-sm ${active ? "font-bold text-ink" : "text-ink-soft"}`}>
                          {conversation.title}
                        </span>
                        <span className="text-xs text-ink-subtle">
                          {shortTime(conversation.updatedAt)}
                        </span>
                      </button>
                      {/* Hiện khi rê chuột, khi đang mở, hoặc khi dùng bàn phím. Màn hình cảm ứng luôn hiện. */}
                      <span className="flex opacity-100 transition-opacity focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">
                        <button
                          type="button"
                          className={iconButtonClass}
                          onClick={() => startRename(conversation)}
                          aria-label={`Đổi tên “${conversation.title}”`}
                          title="Đổi tên"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className={iconButtonClass}
                          onClick={() => void confirmRemove(conversation)}
                          disabled={(busy && active) || remove.isPending}
                          aria-label={`Xóa “${conversation.title}”`}
                          title="Xóa"
                        >
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="grid gap-1.5 border-t border-border-default px-3 py-2.5 text-xs text-ink-muted">
        {list.data && (
          <span>
            Tự xóa sau {list.data.retentionDays} ngày không dùng. Chỉ bạn xem được các cuộc trò
            chuyện này.
          </span>
        )}
        {conversations.length > 0 && (
          <button
            type="button"
            onClick={() => void confirmRemoveAll()}
            disabled={busy || removeAll.isPending}
            className="inline-flex w-fit cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 font-bold text-[#a5402f] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 size={12} /> Xóa tất cả
          </button>
        )}
      </div>
    </nav>
  );
}
