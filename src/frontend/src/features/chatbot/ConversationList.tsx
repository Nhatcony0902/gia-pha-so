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
import { deleteConversation, listConversations, renameConversation } from "./api";
import { conversationTime } from "./chat-format";

export const conversationsKey = (treeId: string) =>
  ["chat-conversations", treeId] as const;

const iconButtonClass =
  "grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-muted hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45";

/** Nút xóa: rê chuột thì biểu tượng thùng rác chuyển đỏ. */
const deleteButtonClass = `${iconButtonClass} hover:not-disabled:text-[#c0392b]`;

const errorText = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;

/**
 * Danh sách cuộc trò chuyện của mình trong gia phả (Task 7): mới nhất trước, đổi tên, xóa từng
 * cuộc. Tự tải và cập nhật danh sách; trang chat chỉ lo mở cuộc được chọn.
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
  const conversations = list.data?.conversations ?? [];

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
        ) : conversations.length === 0 ? (
          <p className="m-0 grid justify-items-center gap-2 px-3 py-8 text-center text-sm text-ink-muted">
            <MessagesSquare size={22} className="text-ink-subtle" />
            Chưa có cuộc trò chuyện nào. Câu hỏi đầu tiên sẽ tạo một cuộc mới.
          </p>
        ) : (
          // Một danh sách, mới nhất trước (máy chủ đã xếp); mỗi cuộc ghi đủ giờ và ngày tháng năm.
          <ul className="m-0 grid list-none gap-0.5 p-0">
                {conversations.map((conversation) => {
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
                          {conversationTime(conversation.updatedAt)}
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
                          className={deleteButtonClass}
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
        )}
      </div>
    </nav>
  );
}
