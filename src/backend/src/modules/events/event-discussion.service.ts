import { createHash } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { ReactionType } from "@prisma/client";
import type {
  EventComment,
  EventCommentsResponse,
  ReactionSummary,
  TimelinePerson,
} from "@family-tree/shared-types";
import type {
  CloudinarySignature,
  EventCommentAttachment,
  ReactionListResponse,
} from "@family-tree/shared-types";
import { requireCloudinary, resourceTypeFromUrl } from "../../common/cloudinary.js";
import { TreeAccessService } from "../access/tree-access.service.js";
import { thumbnailOf } from "../archive/asset-rules.js";
import { destroyStoredFiles } from "../archive/assets.service.js";
import { PrismaService } from "../database/prisma.service.js";
import type { CommentAttachmentDto } from "./events.dto.js";
import { milestoneOf } from "./milestones.js";

/** Số bình luận tối đa trả về cho một sự kiện (mới nhất), đủ cho quy mô dòng họ. */
const COMMENT_LIMIT = 500;
export const COMMENT_MAX_LENGTH = 2000;
/** Thư mục Cloudinary của tệp đính kèm bình luận trên một sự kiện. */
export const commentFolder = (treeId: string, eventId: string) =>
  `family-tree/${treeId}/events/${eventId}/comments`;
const commentInclude = {
  author: { select: { id: true, name: true, avatarUrl: true } },
  reactions: { select: { userId: true, type: true } },
  attachments: { orderBy: { sortOrder: "asc" as const } },
};
type AttachmentRow = {
  id: string;
  kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK";
  url: string;
  name: string;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
};
const attachmentView = (row: AttachmentRow): EventCommentAttachment => ({
  id: row.id,
  kind: row.kind === "IMAGE" || row.kind === "VIDEO" ? row.kind : "DOCUMENT",
  url: row.url,
  thumbnailUrl:
    row.kind === "IMAGE" || row.kind === "VIDEO"
      ? thumbnailOf({ kind: row.kind, url: row.url, isPrivate: false, linkImageUrl: null })
      : null,
  name: row.name,
  format: row.format,
  bytes: row.bytes,
  width: row.width,
  height: row.height,
});
/** `@[Tên](userId)`: người được gắn tên trong bình luận. */
const MENTION = /@\[([^\]\n]{1,120})\]\(([A-Za-z0-9_-]{1,64})\)/g;

/** Gộp cảm xúc thành số lượt theo loại và cảm xúc của người đang xem. */
export function reactionSummary(
  rows: Array<{ userId: string; type: ReactionType }>,
  viewerId: string,
): ReactionSummary {
  const counts: ReactionSummary["counts"] = {};
  for (const row of rows) counts[row.type] = (counts[row.type] ?? 0) + 1;
  return {
    counts,
    total: rows.length,
    mine: rows.find((row) => row.userId === viewerId)?.type ?? null,
  };
}

/**
 * Chuẩn hóa nội dung bình luận: chỉ giữ thẻ gắn tên của thành viên trong gia phả (tên lấy lại
 * từ tài khoản), thẻ không hợp lệ thành chữ thường "@Tên". Trả về cả danh sách người được gắn.
 */
export function normalizeMentions(content: string, members: Map<string, string>) {
  const mentioned = new Set<string>();
  const text = content.replace(MENTION, (_, name: string, id: string) => {
    const memberName = members.get(id);
    if (!memberName) return `@${name}`;
    mentioned.add(id);
    return `@[${memberName.replace(/[\]\n]/g, " ")}](${id})`;
  });
  return { text, mentioned: [...mentioned] };
}

/** Nội dung bình luận thành chữ thường (bỏ thẻ gắn tên), để làm thông báo. */
const plainText = (content: string) => content.replace(MENTION, (_, name: string) => `@${name}`);

@Injectable()
export class EventDiscussionService {
  private readonly logger = new Logger(EventDiscussionService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly treeAccess: TreeAccessService,
  ) {}

  /**
   * Mọi thành viên của gia phả xem, bày tỏ cảm xúc và bình luận được trên sự kiện. Ngày sinh,
   * ngày mất Riêng tư thì chỉ người được thấy ngày đó (không thì 404).
   */
  private async access(treeId: string, eventId: string, userId: string | null, readOnly = false) {
    // Ghi (cảm xúc, bình luận) cần thành viên; `readOnly`: người ngoài xem được gia phả công khai.
    const [viewer, event] = await Promise.all([
      (readOnly
        ? this.treeAccess.viewer(treeId, userId)
        : this.treeAccess.load(treeId, userId ?? "")
      ).catch(() => null),
      this.prisma.familyEvent.findFirst({
        where: { id: eventId, treeId },
        select: {
          id: true,
          title: true,
          createdById: true,
          milestone: true,
          personId: true,
          tree: { select: { name: true } },
        },
      }),
    ]);
    if (!viewer || !event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    const milestone = await milestoneOf(this.prisma, viewer, event);
    return {
      event: { ...event, title: milestone?.shown.title ?? event.title },
      isOwner: viewer.isOwner,
      publicView: viewer.publicView,
    };
  }

  private async members(treeId: string): Promise<TimelinePerson[]> {
    const rows = await this.prisma.membership.findMany({
      where: { treeId },
      select: { user: { select: { id: true, name: true, avatarUrl: true } } },
    });
    return rows
      .map((row) => row.user)
      .sort((left, right) => left.name.localeCompare(right.name, "vi"));
  }

  async setEventReaction(
    treeId: string,
    eventId: string,
    userId: string,
    type: ReactionType | null,
  ): Promise<ReactionSummary> {
    await this.access(treeId, eventId, userId);
    if (type)
      await this.prisma.eventReaction.upsert({
        where: { eventId_userId: { eventId, userId } },
        create: { eventId, userId, type },
        update: { type },
      });
    else await this.prisma.eventReaction.deleteMany({ where: { eventId, userId } });
    const rows = await this.prisma.eventReaction.findMany({
      where: { eventId },
      select: { userId: true, type: true },
    });
    return reactionSummary(rows, userId);
  }

  /** Ai đã bày tỏ cảm xúc với sự kiện, hoặc với một bình luận (`commentId`). */
  async reactionList(
    treeId: string,
    eventId: string,
    userId: string | null,
    commentId: string | null = null,
  ): Promise<ReactionListResponse> {
    await this.access(treeId, eventId, userId, true);
    const select = {
      type: true,
      createdAt: true,
      user: { select: { id: true, name: true, avatarUrl: true } },
    } as const;
    if (commentId) await this.commentOf(eventId, commentId);
    const rows = commentId
      ? await this.prisma.eventCommentReaction.findMany({
          where: { commentId },
          orderBy: { createdAt: "desc" },
          select,
        })
      : await this.prisma.eventReaction.findMany({
          where: { eventId },
          orderBy: { createdAt: "desc" },
          select,
        });
    return {
      reactions: rows.map((row) => ({
        user: row.user,
        type: row.type,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async comments(
    treeId: string,
    eventId: string,
    userId: string | null,
  ): Promise<EventCommentsResponse> {
    const { event, isOwner, publicView } = await this.access(treeId, eventId, userId, true);
    const viewerId = userId ?? "";
    const [rows, mentionable] = await Promise.all([
      this.prisma.eventComment.findMany({
        where: { eventId },
        orderBy: { createdAt: "desc" },
        take: COMMENT_LIMIT,
        include: commentInclude,
      }),
      // Người ngoài không bình luận nên không cần danh sách người nhắc tên được.
      publicView ? Promise.resolve([]) : this.members(treeId),
    ]);
    const canModerate = !publicView && (isOwner || event.createdById === viewerId);
    return {
      comments: rows.reverse().map((row) => this.view(row, viewerId, canModerate)),
      mentionable,
    };
  }

  private view(
    row: {
      id: string;
      parentId: string | null;
      content: string;
      createdAt: Date;
      authorId: string | null;
      author: TimelinePerson | null;
      reactions: Array<{ userId: string; type: ReactionType }>;
      attachments: AttachmentRow[];
    },
    userId: string,
    canModerate: boolean,
  ): EventComment {
    return {
      id: row.id,
      parentId: row.parentId,
      content: row.content,
      attachments: row.attachments.map(attachmentView),
      author: row.author,
      createdAt: row.createdAt.toISOString(),
      reactions: reactionSummary(row.reactions, userId),
      canDelete: canModerate || row.authorId === userId,
    };
  }

  async addComment(
    treeId: string,
    eventId: string,
    userId: string,
    content: string,
    parentId: string | null = null,
    attachments: CommentAttachmentDto[] = [],
  ): Promise<EventComment> {
    const { event, isOwner } = await this.access(treeId, eventId, userId);
    // Chỉ nhận tệp đã tải vào đúng thư mục bình luận của sự kiện bằng chữ ký ở `uploadSignature`.
    if (attachments.length) {
      const { cloudName } = requireCloudinary();
      const folder = `${commentFolder(treeId, eventId)}/`;
      if (
        attachments.some(
          (file) =>
            !file.url.startsWith(`https://res.cloudinary.com/${cloudName}/`) ||
            !file.publicId.startsWith(folder),
        )
      )
        throw new BadRequestException({
          code: "COMMENT_ATTACHMENT_INVALID",
          message: "Tệp đính kèm không hợp lệ. Hãy thử tải lại",
        });
    }
    /** Bình luận gốc để gắn vào, và người được trả lời (tác giả của bình luận đã bấm Trả lời). */
    let reply: { rootId: string; authorId: string | null } | null = null;
    if (parentId) {
      const target = await this.prisma.eventComment.findFirst({
        where: { id: parentId, eventId },
        select: { id: true, parentId: true, authorId: true },
      });
      if (!target)
        throw new NotFoundException({
          code: "COMMENT_NOT_FOUND",
          message: "Bình luận bạn trả lời không còn nữa",
        });
      reply = { rootId: target.parentId ?? target.id, authorId: target.authorId };
    }
    const trimmed = content.trim();
    if (!trimmed && !attachments.length)
      throw new BadRequestException({
        code: "COMMENT_EMPTY",
        message: "Hãy nhập nội dung hoặc đính kèm tệp",
      });
    const members = await this.members(treeId);
    const { text, mentioned } = normalizeMentions(
      trimmed,
      new Map(members.map((member) => [member.id, member.name])),
    );
    if (text.length > COMMENT_MAX_LENGTH)
      throw new BadRequestException({
        code: "COMMENT_TOO_LONG",
        message: `Bình luận dài tối đa ${COMMENT_MAX_LENGTH} ký tự`,
      });
    const author = members.find((member) => member.id === userId);
    const authorName = author?.name ?? "Một thành viên";
    const path = `/trees/${treeId}/timeline?post=${eventId}`;
    const preview =
      plainText(text) ||
      (attachments.every((file) => file.kind === "IMAGE") ? "[Ảnh]" : "[Tệp đính kèm]");
    const snippet = preview.length > 140 ? `${preview.slice(0, 140)}…` : preview;
    const created = await this.prisma.$transaction(async (tx) => {
      const comment = await tx.eventComment.create({
        data: {
          eventId,
          authorId: userId,
          parentId: reply?.rootId ?? null,
          content: text,
          attachments: {
            create: attachments.map((file, index) => ({
              kind: file.kind,
              url: file.url,
              publicId: file.publicId,
              resourceType: resourceTypeFromUrl(file.url),
              name: file.name.trim().slice(0, 300) || "Tệp đính kèm",
              mimeType: file.mimeType ?? null,
              format: file.format ?? null,
              bytes: file.bytes ?? null,
              width: file.width ?? null,
              height: file.height ?? null,
              sortOrder: index,
            })),
          },
        },
        include: commentInclude,
      });
      // Mỗi người một thông báo, ưu tiên: được gắn tên, được trả lời, rồi người tạo sự kiện.
      const recipients = new Map<string, { type: string; title: string }>();
      const notify = (id: string | null, type: string, title: string) => {
        if (id && id !== userId && !recipients.has(id)) recipients.set(id, { type, title });
      };
      for (const id of mentioned)
        notify(id, "EVENT_COMMENT_MENTION", `${authorName} đã nhắc đến bạn trong một bình luận`);
      if (reply)
        notify(reply.authorId, "EVENT_COMMENT_REPLY", `${authorName} đã trả lời bình luận của bạn`);
      notify(event.createdById, "EVENT_COMMENT", `${authorName} đã bình luận về sự kiện của bạn`);
      const notifications = [...recipients].map(([id, item]) => ({ userId: id, ...item }));
      if (notifications.length)
        await tx.notification.createMany({
          data: notifications.map((item) => ({
            ...item,
            sourceType: "FAMILY_TREE",
            sourceName: event.tree.name,
            message: `${event.title}: “${snippet}”`,
            actionUrl: path,
          })),
        });
      return comment;
    });
    return this.view(created, userId, isOwner || event.createdById === userId);
  }

  private async commentOf(eventId: string, commentId: string) {
    const comment = await this.prisma.eventComment.findFirst({
      where: { id: commentId, eventId },
      select: { id: true, authorId: true },
    });
    if (!comment)
      throw new NotFoundException({
        code: "COMMENT_NOT_FOUND",
        message: "Không tìm thấy bình luận",
      });
    return comment;
  }

  async removeComment(
    treeId: string,
    eventId: string,
    commentId: string,
    userId: string,
  ) {
    const { event, isOwner } = await this.access(treeId, eventId, userId);
    const comment = await this.commentOf(eventId, commentId);
    if (!isOwner && event.createdById !== userId && comment.authorId !== userId)
      throw new ForbiddenException({
        code: "COMMENT_DELETE_FORBIDDEN",
        message: "Chỉ người viết, người tạo sự kiện hoặc trưởng họ mới xóa được bình luận này",
      });
    // Tệp của bình luận này và các trả lời (bị xóa theo): dọn trên Cloudinary sau khi xóa trong DB.
    const files = await this.prisma.eventCommentAttachment.findMany({
      where: { comment: { OR: [{ id: commentId }, { parentId: commentId }] } },
      select: { publicId: true, resourceType: true, url: true },
    });
    await this.prisma.eventComment.delete({ where: { id: commentId } });
    await destroyStoredFiles(
      files.map((file) => ({ ...file, isPrivate: false })),
      this.logger,
    );
    return { success: true as const };
  }

  /** Chữ ký tải tệp đính kèm: ai bình luận được trên sự kiện thì tải được. */
  async uploadSignature(
    treeId: string,
    eventId: string,
    userId: string,
  ): Promise<CloudinarySignature> {
    await this.access(treeId, eventId, userId);
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !secret)
      throw new ServiceUnavailableException({
        code: "CLOUDINARY_NOT_CONFIGURED",
        message: "Cloudinary chưa được cấu hình",
      });
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = commentFolder(treeId, eventId);
    const signature = createHash("sha1")
      .update(`folder=${folder}&timestamp=${timestamp}${secret}`)
      .digest("hex");
    return { cloudName, apiKey, timestamp, signature, folder };
  }

  async setCommentReaction(
    treeId: string,
    eventId: string,
    commentId: string,
    userId: string,
    type: ReactionType | null,
  ): Promise<ReactionSummary> {
    await this.access(treeId, eventId, userId);
    await this.commentOf(eventId, commentId);
    if (type)
      await this.prisma.eventCommentReaction.upsert({
        where: { commentId_userId: { commentId, userId } },
        create: { commentId, userId, type },
        update: { type },
      });
    else
      await this.prisma.eventCommentReaction.deleteMany({ where: { commentId, userId } });
    const rows = await this.prisma.eventCommentReaction.findMany({
      where: { commentId },
      select: { userId: true, type: true },
    });
    return reactionSummary(rows, userId);
  }
}
