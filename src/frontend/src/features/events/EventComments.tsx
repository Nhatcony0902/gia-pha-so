import type {
  EventComment,
  EventCommentAttachmentInput,
  EventCommentsResponse,
  ReactionSummary,
  ReactionType,
  TimelinePerson,
  TimelineResponse,
} from "@family-tree/shared-types";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Paperclip, SendHorizontal } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import {
  COMMENT_FILE_ACCEPT,
  COMMENT_MAX_FILES,
  CommentAttachmentList,
  PendingAttachments,
  useCommentUploads,
} from "./CommentAttachments";
import { useAuth } from "../../app/providers/AuthProvider";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Avatar } from "../../components/ui/Avatar";
import {
  addEventComment,
  deleteEventComment,
  getEventComments,
  setCommentReaction,
} from "./api";
import {
  commentSegments,
  encodeMentions,
  foldVietnamese,
  mentionQueryAt,
} from "./mentions";
import {
  ReactionButton,
  ReactionCounts,
  applyReaction,
  type ReactionSource,
} from "./Reactions";

const COMMENT_MAX_LENGTH = 2000;
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

export const commentsKey = (treeId: string, eventId: string) => [
  "event-comments",
  treeId,
  eventId,
];

/** Sửa một bài sự kiện trong bộ nhớ đệm của dòng thời gian (số bình luận, cảm xúc). */
export function patchTimelineEvent(
  client: QueryClient,
  treeId: string,
  eventId: string,
  patch: (entry: TimelineResponse["entries"][number]) => Partial<TimelineResponse["entries"][number]>,
) {
  client.setQueryData<TimelineResponse>(["timeline", treeId], (data) =>
    data
      ? {
          ...data,
          entries: data.entries.map((entry) =>
            entry.eventId === eventId ? { ...entry, ...patch(entry) } : entry,
          ),
        }
      : data,
  );
}

const relativeFormat = new Intl.RelativeTimeFormat("vi", { numeric: "auto" });
const shortDate = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
function commentTime(value: string) {
  const seconds = (Date.now() - new Date(value).getTime()) / 1000;
  if (seconds < 60) return "Vừa xong";
  if (seconds < 3600) return relativeFormat.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86_400) return relativeFormat.format(-Math.floor(seconds / 3600), "hour");
  if (seconds < 7 * 86_400) return relativeFormat.format(-Math.floor(seconds / 86_400), "day");
  return shortDate.format(new Date(value));
}

function CommentText({ content }: { content: string }) {
  return (
    <p className="m-0 text-sm leading-5 break-words whitespace-pre-line text-ink">
      {commentSegments(content).map((segment, index) =>
        segment.kind === "text" ? (
          <span key={index}>{segment.text}</span>
        ) : (
          <span key={index} className="font-semibold text-accent-deep">
            {segment.name}
          </span>
        ),
      )}
    </p>
  );
}

function CommentItem({
  comment,
  reply,
  readOnly,
  reactionSource,
  onReact,
  onReply,
  onDelete,
}: {
  comment: EventComment;
  /** Chỉ đọc: ẩn nút cảm xúc, trả lời. */
  readOnly: boolean;
  /** Trả lời: ảnh đại diện nhỏ hơn (đã thụt vào dưới bình luận gốc). */
  reply?: boolean;
  /** Bấm số cảm xúc để xem ai đã bày tỏ. */
  reactionSource: ReactionSource;
  onReact: (type: ReactionType | null) => void;
  onReply: () => void;
  onDelete: () => void;
}) {
  const name = comment.author?.name ?? "Tài khoản đã xóa";
  return (
    <div className="flex items-start gap-2">
      <Avatar
        name={name}
        src={comment.author?.avatarUrl}
        size={reply ? "xs" : "sm"}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        {/* Huy hiệu cảm xúc gắn vào góc dưới của cả bình luận (chữ và ảnh), nằm trên cùng để
            ảnh đính kèm không che mất. */}
        <div className="relative inline-grid max-w-full justify-items-start">
          <div className="max-w-full rounded-2xl bg-neutral-100 px-3 py-1.5">
            <p className="m-0 text-xs font-bold text-ink">{name}</p>
            {comment.content && <CommentText content={comment.content} />}
          </div>
          <CommentAttachmentList attachments={comment.attachments} />
          {comment.reactions.total > 0 && (
            <ReactionCounts
              summary={comment.reactions}
              compact
              source={reactionSource}
              className="absolute -right-2 -bottom-2.5 z-10 rounded-full bg-white py-px pr-1.5 pl-0.5 shadow-[0_1px_4px_rgba(16,40,33,0.2)]"
            />
          )}
        </div>
        <div
          className={`flex flex-wrap items-center gap-3 pl-3 text-xs text-ink-subtle ${comment.reactions.total > 0 ? "mt-1.5" : "mt-0.5"}`}
        >
          <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString("vi-VN")}>
            {commentTime(comment.createdAt)}
          </time>
          {!readOnly && (
            <>
              <ReactionButton variant="comment" mine={comment.reactions.mine} onChange={onReact} />
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-xs font-bold text-ink-subtle hover:underline"
                onClick={onReply}
              >
                Trả lời
              </button>
            </>
          )}
          {comment.canDelete && (
            <button
              type="button"
              className="cursor-pointer border-0 bg-transparent p-0 text-xs font-bold text-ink-subtle hover:text-[#a33d32] hover:underline"
              onClick={onDelete}
            >
              Xóa
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Ô viết bình luận có gắn tên: gõ "@" để chọn thành viên. Ô nhập hiện "@Tên", khi gửi mới đổi
 * thành thẻ gắn tên. Enter để gửi, Shift+Enter để xuống dòng.
 */
function CommentComposer({
  treeId,
  eventId,
  mentionable,
  busy,
  onSubmit,
  reply,
  mention,
  placeholder = "Viết bình luận…",
  onCancel,
}: {
  treeId: string;
  eventId: string;
  mentionable: TimelinePerson[];
  busy: boolean;
  onSubmit: (content: string, attachments: EventCommentAttachmentInput[]) => Promise<boolean>;
  /** Ô trả lời trong một luồng: nhỏ hơn, tự lấy tiêu điểm, Esc để đóng. */
  reply?: boolean;
  /** Gắn sẵn tên người được trả lời. */
  mention?: TimelinePerson | null;
  placeholder?: string;
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const notice = useNotifications();
  const [text, setText] = useState(() => (mention ? `@${mention.name} ` : ""));
  const [chosen, setChosen] = useState<TimelinePerson[]>(() => (mention ? [mention] : []));
  const [query, setQuery] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const uploads = useCommentUploads(treeId, eventId, (message) =>
    notice.alert("Không đính kèm được", message),
  );
  /** Dán ảnh (chụp màn hình, ảnh sao chép) hoặc tệp vào ô bình luận thì đính kèm luôn. */
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files);
    if (!files.length) return;
    event.preventDefault();
    // Ảnh chụp màn hình dán vào thường tên "image.png": đặt tên theo giờ dán cho dễ phân biệt.
    const stamp = new Date().toLocaleString("vi-VN").replace(/[/:]/g, "-");
    uploads.add(
      files.map((file, index) =>
        file.name && file.name !== "image.png"
          ? file
          : new File(
              [file],
              `Ảnh dán ${stamp}${files.length > 1 ? ` (${index + 1})` : ""}.${file.type.split("/")[1] || "png"}`,
              { type: file.type },
            ),
      ),
    );
  };

  const candidates = useMemo(() => {
    if (!query) return [];
    const needle = foldVietnamese(query.query.trim());
    return mentionable
      .filter((person) => person.id !== user?.id)
      .filter((person) => !needle || foldVietnamese(person.name).includes(needle))
      .slice(0, 6);
  }, [query, mentionable, user?.id]);
  const showList = Boolean(query) && candidates.length > 0;

  const resize = () => {
    const element = input.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  };
  useEffect(resize, [text]);

  const detect = (value: string, caret: number) => {
    setQuery(mentionQueryAt(value, caret));
    setActive(0);
  };
  // Ô trả lời: lấy tiêu điểm, con trỏ sau tên đã gắn sẵn.
  useEffect(() => {
    if (!reply) return;
    const element = input.current;
    element?.focus();
    element?.setSelectionRange(element.value.length, element.value.length);
  }, [reply]);

  /** Thay đoạn "@..." đang gõ bằng tên người được chọn. */
  const choose = (person: TimelinePerson) => {
    if (!query) return;
    const element = input.current;
    const start = query.start;
    const inserted = `@${person.name} `;
    const next = `${text.slice(0, start)}${inserted}${text.slice(start + 1 + query.query.length)}`;
    setText(next);
    setChosen((list) => (list.some((item) => item.id === person.id) ? list : [...list, person]));
    setQuery(null);
    requestAnimationFrame(() => {
      const position = start + inserted.length;
      element?.focus();
      element?.setSelectionRange(position, position);
    });
  };

  // Gửi được khi có chữ hoặc tệp, và mọi tệp đã tải lên xong (tệp lỗi phải tải lại hoặc bỏ).
  const canSend =
    !busy && !uploads.uploading && !uploads.failed && Boolean(text.trim() || uploads.ready.length);
  const submit = async () => {
    // Đã xóa phần "@Tên" thì không gắn tên người đó nữa.
    const content = encodeMentions(text.trim(), chosen.filter((person) => text.includes(`@${person.name}`)));
    if (!canSend) return;
    if (await onSubmit(content, uploads.ready)) {
      setText("");
      setChosen([]);
      setQuery(null);
      uploads.clear();
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showList) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((index) => (index + step + candidates.length) % candidates.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        choose(candidates[active]!);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setQuery(null);
        return;
      }
    }
    if (event.key === "Escape" && onCancel) {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className="flex items-start gap-2">
      <Avatar
        name={user?.name ?? "?"}
        src={user?.avatarUrl}
        size={reply ? "xs" : "sm"}
        className="mt-0.5"
      />
      <div className="relative min-w-0 flex-1">
        {showList && (
          <ul
            role="listbox"
            aria-label="Gắn tên thành viên"
            className="absolute bottom-full left-0 z-30 m-0 mb-1 max-h-56 w-full max-w-72 list-none overflow-y-auto rounded-xl border border-border-default bg-white p-1 shadow-[0_12px_32px_rgba(16,40,33,0.18)]"
          >
            {candidates.map((person, index) => (
              <li key={person.id} role="option" aria-selected={index === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(index)}
                  // Giữ tiêu điểm trong ô nhập.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(person)}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 px-2 py-1.5 text-left text-sm text-ink ${index === active ? "bg-surface-hover" : "bg-transparent"}`}
                >
                  <Avatar name={person.name} src={person.avatarUrl} size="xs" />
                  <span className="min-w-0 truncate">{person.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-2xl bg-neutral-100 py-1 pr-1 pl-3 focus-within:ring-2 focus-within:ring-focus/40">
          <PendingAttachments items={uploads.items} onRemove={uploads.remove} onRetry={uploads.retry} />
          <div className="flex items-end gap-1">
            <textarea
              ref={input}
              rows={1}
              value={text}
              maxLength={COMMENT_MAX_LENGTH}
              disabled={busy}
              aria-label={reply ? placeholder : "Viết bình luận"}
              placeholder={placeholder}
              onChange={(event) => {
                setText(event.target.value);
                detect(event.target.value, event.target.selectionStart);
              }}
              onClick={(event) => detect(text, event.currentTarget.selectionStart)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              onBlur={() => setQuery(null)}
              className="max-h-40 min-h-8 flex-1 resize-none border-0 bg-transparent py-1.5 text-sm leading-5 text-ink outline-none placeholder:text-ink-subtle"
            />
            <input
              ref={filePicker}
              type="file"
              multiple
              accept={COMMENT_FILE_ACCEPT}
              className="hidden"
              onChange={(event) => {
                uploads.add(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
            <button
              type="button"
              aria-label="Đính kèm ảnh, tệp"
              title="Đính kèm ảnh, tệp (hoặc dán ảnh vào ô)"
              disabled={busy || uploads.items.length >= COMMENT_MAX_FILES}
              onClick={() => filePicker.current?.click()}
              className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-soft hover:bg-surface-hover disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent"
            >
              <Paperclip size={16} />
            </button>
            <button
              type="button"
              aria-label="Gửi bình luận"
              title={uploads.uploading ? "Đang tải tệp lên…" : "Gửi"}
              disabled={!canSend}
              onClick={() => void submit()}
              className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-accent-deep hover:bg-surface-hover disabled:cursor-default disabled:text-ink-subtle disabled:opacity-60 disabled:hover:bg-transparent"
            >
              <SendHorizontal size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Phần bình luận dưới một bài sự kiện: danh sách, cảm xúc từng bình luận, ô viết có gắn tên. */
export function EventComments({
  treeId,
  eventId,
  className = "border-t border-border-default px-4 pt-3 pb-4",
  readOnly = false,
}: {
  treeId: string;
  eventId: string;
  /** Khung ngoài: mặc định là phần cuối của bài trên dòng thời gian. */
  className?: string;
  /** Người ngoài xem gia phả công khai: chỉ đọc bình luận, không viết, trả lời, bày tỏ cảm xúc. */
  readOnly?: boolean;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const { user } = useAuth();
  const key = commentsKey(treeId, eventId);
  /** Luồng đang mở ô trả lời; key đổi mỗi lần bấm "Trả lời" để ô nhập dựng lại với tên mới. */
  const [replyTo, setReplyTo] = useState<{
    rootId: string;
    name: string;
    mention: TimelinePerson | null;
    key: number;
  } | null>(null);
  const query = useQuery({
    queryKey: key,
    queryFn: () => getEventComments(treeId, eventId),
  });
  const update = (change: (data: EventCommentsResponse) => EventCommentsResponse) =>
    client.setQueryData<EventCommentsResponse>(key, (data) => (data ? change(data) : data));
  const setCommentReactions = (commentId: string, reactions: ReactionSummary) =>
    update((data) => ({
      ...data,
      comments: data.comments.map((item) =>
        item.id === commentId ? { ...item, reactions } : item,
      ),
    }));

  const add = useMutation({
    mutationFn: (body: {
      content: string;
      parentId?: string;
      attachments: EventCommentAttachmentInput[];
    }) => addEventComment(treeId, eventId, body),
    onSuccess: (comment) => {
      update((data) => ({ ...data, comments: [...data.comments, comment] }));
      if (comment.parentId) setReplyTo(null);
      patchTimelineEvent(client, treeId, eventId, (entry) => ({
        commentCount: entry.commentCount + 1,
      }));
    },
    onError: (error) => notice.alert("Không thể gửi bình luận", errorText(error)),
  });
  const react = useMutation({
    mutationFn: ({ comment, type }: { comment: EventComment; type: ReactionType | null }) =>
      setCommentReaction(treeId, eventId, comment.id, type),
    onMutate: ({ comment, type }) =>
      setCommentReactions(comment.id, applyReaction(comment.reactions, type)),
    onSuccess: (reactions, { comment }) => setCommentReactions(comment.id, reactions),
    onError: (error, { comment }) => {
      setCommentReactions(comment.id, comment.reactions);
      notice.alert("Không thể bày tỏ cảm xúc", errorText(error));
    },
  });
  const remove = async (comment: EventComment) => {
    if (
      !(await notice.confirm("Xóa bình luận?", "Bình luận sẽ bị xóa vĩnh viễn.", {
        confirm: "Xóa",
        cancel: "Quay lại",
      }))
    )
      return;
    try {
      await deleteEventComment(treeId, eventId, comment.id);
      // Xóa bình luận gốc thì máy chủ xóa luôn các trả lời.
      const gone = (item: EventComment) => item.id === comment.id || item.parentId === comment.id;
      const removed = (query.data?.comments ?? []).filter(gone).length || 1;
      update((data) => ({ ...data, comments: data.comments.filter((item) => !gone(item)) }));
      if (replyTo?.rootId === comment.id) setReplyTo(null);
      patchTimelineEvent(client, treeId, eventId, (entry) => ({
        commentCount: Math.max(0, entry.commentCount - removed),
      }));
    } catch (error) {
      notice.alert("Không thể xóa bình luận", errorText(error));
    }
  };

  const comments = query.data?.comments ?? [];
  /** Bình luận gốc và các trả lời của từng bình luận (theo thứ tự thời gian). */
  const { roots, replies } = useMemo(() => {
    const ids = new Set(comments.map((comment) => comment.id));
    const roots: EventComment[] = [];
    const replies = new Map<string, EventComment[]>();
    for (const comment of comments) {
      // Bình luận gốc nằm ngoài giới hạn tải thì trả lời hiện như bình luận gốc.
      if (comment.parentId && ids.has(comment.parentId))
        replies.set(comment.parentId, [...(replies.get(comment.parentId) ?? []), comment]);
      else roots.push(comment);
    }
    return { roots, replies };
  }, [comments]);
  /**
   * Trả lời bình luận của ai thì gắn sẵn "@Tên" người đó (xóa đi được như chữ thường). Trả lời
   * chính mình thì không gắn.
   */
  const startReply = (root: EventComment, target: EventComment) =>
    setReplyTo({
      rootId: root.id,
      name: target.author?.name ?? "bình luận",
      mention: target.author && target.author.id !== user?.id ? target.author : null,
      key: Date.now(),
    });
  const submit = async (
    content: string,
    attachments: EventCommentAttachmentInput[],
    parentId?: string,
  ) => {
    try {
      await add.mutateAsync({ content, attachments, ...(parentId ? { parentId } : {}) });
      return true;
    } catch {
      return false;
    }
  };
  const itemProps = (comment: EventComment) => ({
    comment,
    readOnly,
    reactionSource: { treeId, eventId, commentId: comment.id },
    onReact: (type: ReactionType | null) => react.mutate({ comment, type }),
    onDelete: () => void remove(comment),
  });

  return (
    <section className={`grid gap-3 ${className}`} aria-label="Bình luận">
      {query.isLoading && <p className="m-0 text-sm text-ink-subtle">Đang tải bình luận…</p>}
      {query.isError && (
        <p className="m-0 text-sm text-[#8d3d32]">
          Không thể tải bình luận.{" "}
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-accent-deep hover:underline"
            onClick={() => query.refetch()}
          >
            Thử lại
          </button>
        </p>
      )}
      {roots.length > 0 && (
        <ul className="m-0 grid list-none gap-3.5 p-0">
          {roots.map((root) => {
            const thread = replies.get(root.id) ?? [];
            const replying = replyTo?.rootId === root.id ? replyTo : null;
            return (
              <li key={root.id} className="grid gap-2.5">
                <CommentItem {...itemProps(root)} onReply={() => startReply(root, root)} />
                {(thread.length > 0 || replying) && (
                  // Thụt vào bằng ảnh đại diện + khoảng cách của bình luận gốc.
                  <div className="ml-10 grid gap-2.5">
                    {thread.length > 0 && (
                      <ul className="m-0 grid list-none gap-2.5 p-0" aria-label="Trả lời">
                        {thread.map((reply) => (
                          <li key={reply.id}>
                            <CommentItem
                              {...itemProps(reply)}
                              reply
                              onReply={() => startReply(root, reply)}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                    {replying && query.data && (
                      <CommentComposer
                        key={replying.key}
                        treeId={treeId}
                        eventId={eventId}
                        reply
                        mentionable={query.data.mentionable}
                        mention={replying.mention}
                        placeholder={`Trả lời ${replying.name}…`}
                        busy={add.isPending}
                        onCancel={() => setReplyTo(null)}
                        onSubmit={(content, attachments) => submit(content, attachments, root.id)}
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {readOnly && query.data && !roots.length && (
        <p className="m-0 text-sm text-ink-subtle">Chưa có bình luận.</p>
      )}
      {query.data && !readOnly && (
        <CommentComposer
          treeId={treeId}
          eventId={eventId}
          mentionable={query.data.mentionable}
          busy={add.isPending}
          onSubmit={(content, attachments) => submit(content, attachments)}
        />
      )}
    </section>
  );
}
