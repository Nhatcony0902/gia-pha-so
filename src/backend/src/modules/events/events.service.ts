import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  CloudinarySignature,
  FamilyEventDetail,
  Gender,
  NotificationListResponse,
  TimelineEntry,
  TimelineResponse,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { MailOutboxService } from "../mail/mail-outbox.service.js";
import {
  eventCanceledMail,
  eventInvitationMail,
  eventReminderMail,
  eventUpdatedMail,
  formatDateTime,
  webUrl,
} from "../mail/mail-templates.js";
import { summaryInclude, treeLocation, treeSummary } from "../access/tree-summary.js";
import {
  destroyAsset,
  optionalCloudinary,
  requireCloudinary,
  resourceTypeFromUrl,
} from "../../common/cloudinary.js";
import { destroyStoredFiles } from "../archive/assets.service.js";
import { thumbnailOf } from "../archive/asset-rules.js";
import { TreeAccessService } from "../access/tree-access.service.js";
import { linkedPersons } from "../access/person-code.js";
import { FaceWorkerService } from "../faces/face-worker.service.js";
import { reactionSummary } from "./event-discussion.service.js";
import { notificationCategory } from "@family-tree/shared-types/notifications";
import {
  milestoneOf,
  milestonePersonSelect,
  syncMilestones,
  visibleMilestone,
} from "./milestones.js";
import type {
  AddEventMediaDto,
  CreateEventDto,
  SetEventCoverDto,
  UpdateEventDto,
} from "./events.dto.js";

const iso = (value: Date | null) => value?.toISOString() ?? null;
const eventPath = (treeId: string, eventId: string) =>
  `/trees/${treeId}/events/${eventId}`;
const READ_NOTIFICATION_TTL_MS = 90 * 24 * 60 * 60_000;
const NOTIFICATION_CLEANUP_EVERY_MS = 60 * 60_000;

@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private lastNotificationCleanup = 0;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailOutboxService) private readonly outbox: MailOutboxService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Optional() @Inject(FaceWorkerService) private readonly faces?: FaceWorkerService,
  ) {}

  onModuleInit() {
    const tick = async () => {
      await this.processDueEvents();
      await this.cleanupNotifications();
    };
    const initial = setTimeout(() => void tick(), 5_000);
    initial.unref();
    this.timer = setInterval(() => void tick(), 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async treeAccess(treeId: string, userId: string) {
    const tree = await this.prisma.familyTree.findFirst({
      where: { id: treeId, memberships: { some: { userId } } },
      include: summaryInclude(userId),
    });
    if (!tree)
      throw new NotFoundException({
        code: "TREE_NOT_FOUND",
        message: "Không tìm thấy gia phả",
      });
    return tree;
  }

  /** Tạo sự kiện: OWNER, hoặc tài khoản được OWNER cấp quyền tạo sự kiện. */
  private async assertCanCreate(treeId: string, userId: string) {
    const tree = await this.treeAccess(treeId, userId);
    if (!treeSummary(tree).canCreateEvent)
      throw new ForbiddenException({
        code: "EVENT_CREATE_FORBIDDEN",
        message: "Bạn chưa được trưởng họ cấp quyền tạo sự kiện",
      });
    return tree;
  }

  /** Người tạo toàn quyền với sự kiện của mình. OWNER quản lý được mọi sự kiện. */
  private async assertManager(treeId: string, eventId: string, userId: string) {
    const tree = await this.treeAccess(treeId, userId);
    const event = await this.prisma.familyEvent.findFirst({
      where: { id: eventId, treeId },
      select: { createdById: true, milestone: true },
    });
    if (!event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    // Ngày sinh, ngày mất tự tạo từ hồ sơ: không sửa, xóa, mời khách, đổi ảnh bìa ở đây.
    if (event.milestone)
      throw new BadRequestException({
        code: "EVENT_MILESTONE_READONLY",
        message: "Sự kiện ngày sinh, ngày mất lấy từ hồ sơ. Hãy sửa ngày trong hồ sơ thành viên",
      });
    if (
      tree.memberships[0]?.role !== "OWNER" &&
      event.createdById !== userId
    )
      throw new ForbiddenException({
        code: "EVENT_WRITE_FORBIDDEN",
        message: "Chỉ người tạo sự kiện hoặc trưởng họ mới quản lý được sự kiện này",
      });
    return tree;
  }

  private validateDates(startAt: Date, endAt: Date | null) {
    if (
      Number.isNaN(startAt.getTime()) ||
      (endAt && Number.isNaN(endAt.getTime()))
    )
      throw new BadRequestException({
        code: "EVENT_DATE_INVALID",
        message: "Thời gian sự kiện không hợp lệ",
      });
    if (endAt && endAt <= startAt)
      throw new BadRequestException({
        code: "EVENT_END_BEFORE_START",
        message: "Thời gian kết thúc phải sau thời gian bắt đầu",
      });
  }

  private validateFutureStart(startAt: Date) {
    if (startAt <= new Date())
      throw new BadRequestException({
        code: "EVENT_START_IN_PAST",
        message: "Thời gian bắt đầu không được ở trong quá khứ",
      });
  }

  private assertNotStarted(startAt: Date) {
    if (startAt <= new Date())
      throw new BadRequestException({
        code: "EVENT_ALREADY_STARTED",
        message: "Không thể thay đổi sự kiện sau khi sự kiện đã bắt đầu",
      });
  }

  /**
   * Dòng thời gian: thành viên, hoặc người ngoài xem gia phả công khai (chỉ đọc: không có khách
   * mời, không có tư liệu Riêng tư).
   */
  async timeline(treeId: string, userId: string | null): Promise<TimelineResponse> {
    const access = await this.access.viewer(treeId, userId);
    const publicView = access.publicView;
    const [tree, people] = await Promise.all([
      this.prisma.familyTree.findUniqueOrThrow({
        where: { id: treeId },
        include: summaryInclude(access.userId),
      }),
      this.prisma.person.findMany({
        where: { familyTrees: { some: { treeId } } },
        select: milestonePersonSelect,
      }),
    ]);
    // Ngày sinh, ngày mất theo hồ sơ hiện tại: tạo sự kiện còn thiếu, cập nhật ngày đã đổi.
    await syncMilestones(this.prisma, treeId, people);
    const peopleById = new Map(people.map((person) => [person.id, person]));
    const events = await this.prisma.familyEvent.findMany({
        where: { treeId },
        orderBy: { startAt: "asc" },
        include: {
          createdBy: { select: { id: true, name: true, avatarUrl: true } },
          guests: {
            orderBy: { acceptedAt: "asc" },
            select: {
              userId: true,
              acceptedAt: true,
              declinedAt: true,
              user: { select: { id: true, name: true, avatarUrl: true } },
            },
          },
          // Mọi tư liệu của sự kiện (thường chỉ vài chục): ảnh, video để xem trước, còn lại là tệp.
          media: {
            where: { source: "EVENT", ...(publicView ? { isPrivate: false } : {}) },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              kind: true,
              url: true,
              isPrivate: true,
              linkImageUrl: true,
              title: true,
              format: true,
              bytes: true,
            },
          },
          reactions: { select: { userId: true, type: true } },
          _count: { select: { comments: true } },
        },
      });
    // Mã số hồ sơ của người tạo sự kiện trong gia phả (khách chưa liên kết thì không có).
    const creatorIds = [...new Set(events.flatMap((event) => event.createdById ?? []))];
    const creatorLinks = await this.prisma.membership.findMany({
      where: { treeId, userId: { in: creatorIds }, personId: { not: null } },
      select: { userId: true, personId: true },
    });
    const creatorNames = await linkedPersons(
      this.prisma,
      treeId,
      creatorLinks.map((row) => row.personId),
    );
    const creatorCode = new Map(
      creatorLinks.map((row) => [row.userId, creatorNames.get(row.personId!)?.code ?? null]),
    );
    const entries: TimelineEntry[] = events.flatMap((event): TimelineEntry[] => {
      // Sự kiện ngày sinh, ngày mất: nội dung lấy từ hồ sơ; ẩn nếu ngày Riêng tư với người xem
      // hoặc hồ sơ không còn ngày đầy đủ.
      let own: Pick<
        TimelineEntry,
        | "kind"
        | "category"
        | "title"
        | "description"
        | "location"
        | "imageUrl"
        | "startAt"
        | "endAt"
        | "personId"
        | "createdBy"
        | "personGender"
        | "personDeceased"
      >;
      if (event.milestone) {
        const person = event.personId ? peopleById.get(event.personId) : undefined;
        const shown = person && visibleMilestone(access, person, event.milestone);
        if (!person || !shown) return [];
        own = {
          kind: event.milestone,
          category: event.milestone,
          title: person.fullName,
          description: null,
          location: shown.location,
          imageUrl: person.avatarUrl,
          startAt: shown.startAt.toISOString(),
          endAt: shown.endAt.toISOString(),
          personId: person.id,
          createdBy: null,
          personGender: person.gender,
          personDeceased: person.isDeceased,
        };
      } else
        own = {
          kind: "EVENT",
          category: event.category,
          title: event.title,
          description: event.description,
          location: event.location,
          imageUrl: event.coverUrl,
          startAt: event.startAt.toISOString(),
          endAt: iso(event.endAt),
          personId: null,
          createdBy: event.createdBy
            ? { ...event.createdBy, code: creatorCode.get(event.createdBy.id) ?? null }
            : null,
          personGender: null,
          personDeceased: false,
        };
      // Người ngoài không thấy khách mời.
      const guests = publicView ? [] : event.guests;
      const answered = guests.filter((guest) => !guest.declinedAt);
      const accepted = answered.filter((guest) => guest.acceptedAt);
      const mine = userId ? guests.find((guest) => guest.userId === userId) : undefined;
      const visuals = event.media.flatMap((media) => {
        const thumbnail =
          media.kind === "IMAGE" || media.kind === "VIDEO" ? thumbnailOf(media) : null;
        return thumbnail
          ? [{ id: media.id, url: thumbnail, kind: media.kind as "IMAGE" | "VIDEO" }]
          : [];
      });
      const visualIds = new Set(visuals.map((media) => media.id));
      const files = event.media.filter((media) => !visualIds.has(media.id));
      return [{
        id: event.id,
        eventId: event.id,
        ...own,
        invitedCount: guests.length,
        acceptedCount: accepted.length,
        participants: accepted
          .flatMap((guest) => (guest.user ? [guest.user] : []))
          .slice(0, 5),
        mediaCount: event.media.length,
        visualCount: visuals.length,
        mediaPreview: visuals.slice(0, 4),
        filePreview: files.slice(0, 3).map((media) => ({
          id: media.id,
          kind: media.kind,
          name: media.title ?? (media.kind === "LINK" ? media.url : "Tư liệu"),
          format: media.format,
          bytes: media.bytes,
          isPrivate: media.isPrivate,
        })),
        reactions: reactionSummary(event.reactions, access.userId),
        commentCount: event._count.comments,
        myInvitationStatus: !mine
          ? null
          : mine.declinedAt
            ? "DECLINED"
            : mine.acceptedAt
              ? "ACCEPTED"
              : "PENDING",
      }];
    });
    entries.sort((left, right) => left.startAt.localeCompare(right.startAt));
    const summary = treeSummary(tree, publicView);
    return {
      tree: summary,
      entries,
      canCreateEvent: summary.canCreateEvent,
    };
  }

  async create(treeId: string, userId: string, body: CreateEventDto) {
    await this.assertCanCreate(treeId, userId);
    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    this.validateDates(startAt, endAt);
    this.validateFutureStart(startAt);
    const event = await this.prisma.familyEvent.create({
      data: {
        treeId,
        createdById: userId,
        title: body.title.trim(),
        category: body.category,
        description: body.description?.trim() || null,
        location: body.location?.trim() || null,
        latitude: body.locationPoint?.latitude ?? null,
        longitude: body.locationPoint?.longitude ?? null,
        startAt,
        endAt,
      },
    });
    return { id: event.id };
  }

  /**
   * Sự kiện người xem thấy được. Ghi cần thành viên; `readOnly`: người ngoài xem được sự kiện của
   * gia phả công khai.
   */
  private async accessibleEvent(
    treeId: string,
    eventId: string,
    userId: string | null,
    readOnly = false,
  ) {
    const access = await (readOnly
      ? this.access.viewer(treeId, userId)
      : this.access.load(treeId, userId ?? "")
    ).catch(() => null);
    if (!access)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    const membership = { role: access.membership.role };
    const event = await this.prisma.familyEvent.findFirst({
      where: { id: eventId, treeId },
      include: {
        tree: { select: { name: true } },
        createdBy: { select: { id: true, name: true, email: true } },
        guests: {
          include: { user: { select: { name: true, avatarUrl: true } } },
          orderBy: { invitedAt: "asc" },
        },
        media: {
          where: { source: "EVENT" },
          orderBy: { createdAt: "desc" },
        },
        reactions: { select: { userId: true, type: true } },
        _count: { select: { comments: true } },
      },
    });
    if (!event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    // Ngày sinh, ngày mất Riêng tư: người không được thấy nhận 404 như sự kiện không tồn tại.
    const milestone = await milestoneOf(this.prisma, access, event);
    return { event, membership, milestone, publicView: access.publicView };
  }

  async detail(
    treeId: string,
    eventId: string,
    userId: string | null,
  ): Promise<FamilyEventDetail> {
    const { event, membership, milestone, publicView } = await this.accessibleEvent(
      treeId,
      eventId,
      userId,
      true,
    );
    // Ngày sinh, ngày mất không có người tổ chức: không ai sửa, xóa ở đây (sửa trong hồ sơ).
    const canManage =
      !publicView &&
      !milestone &&
      (membership.role === "OWNER" || (userId !== null && event.createdById === userId));
    // Người ngoài: không thấy khách mời, email người tổ chức và tư liệu Riêng tư.
    const guests = publicView ? [] : event.guests;
    const media = publicView ? event.media.filter((item) => !item.isPrivate) : event.media;
    const shown = milestone?.shown;
    return {
      id: event.id,
      treeId: event.treeId,
      treeName: event.tree.name,
      title: shown?.title ?? event.title,
      category: milestone?.kind ?? event.category,
      description: milestone ? null : event.description,
      location: shown ? shown.location : event.location,
      locationPoint: milestone ? null : treeLocation(event),
      coverUrl: milestone ? null : event.coverUrl,
      startAt: (shown?.startAt ?? event.startAt).toISOString(),
      endAt: iso(shown?.endAt ?? event.endAt),
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
      createdBy:
        event.createdBy && publicView ? { ...event.createdBy, email: "" } : event.createdBy,
      milestone: milestone
        ? {
            kind: milestone.kind,
            person: {
              id: milestone.person.id,
              fullName: milestone.person.fullName,
              avatarUrl: milestone.person.avatarUrl,
              gender: milestone.person.gender,
              isDeceased: milestone.person.isDeceased,
            },
          }
        : null,
      reactions: reactionSummary(event.reactions, userId ?? ""),
      commentCount: event._count.comments,
      guests: guests.map((guest) => ({
        id: guest.id,
        email: guest.email,
        userId: guest.userId,
        name: guest.user?.name ?? null,
        avatarUrl: guest.user?.avatarUrl ?? null,
        invitedAt: guest.invitedAt.toISOString(),
        status: guest.declinedAt
          ? ("DECLINED" as const)
          : guest.acceptedAt
            ? ("ACCEPTED" as const)
            : ("PENDING" as const),
        acceptedAt: iso(guest.acceptedAt),
        declinedAt: iso(guest.declinedAt),
      })),
      media: media.map((media) => ({
        id: media.id,
        url: media.url,
        publicId: media.publicId ?? "",
        type: media.kind === "IMAGE" ? ("IMAGE" as const) : ("DOCUMENT" as const),
        originalName: media.title ?? "Tư liệu",
        mimeType: media.mimeType,
        format: media.format,
        bytes: media.bytes,
        width: media.width,
        height: media.height,
        createdAt: media.createdAt.toISOString(),
      })),
      canManage,
      canEdit: canManage && event.startAt > new Date(),
      // Thành viên xem được sự kiện đều góp tư liệu được (xem assertCanUploadMedia). Người ngoài: không.
      canUploadMedia: !publicView,
      myInvitationStatus: (() => {
        const invitation = userId ? guests.find((guest) => guest.userId === userId) : undefined;
        if (invitation?.declinedAt) return "DECLINED" as const;
        if (invitation?.acceptedAt) return "ACCEPTED" as const;
        return invitation ? ("PENDING" as const) : null;
      })(),
    };
  }

  async update(
    treeId: string,
    eventId: string,
    userId: string,
    body: UpdateEventDto,
  ) {
    await this.assertManager(treeId, eventId, userId);
    const current = await this.prisma.familyEvent.findFirst({
      where: { id: eventId, treeId },
    });
    if (!current)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    this.assertNotStarted(current.startAt);
    const startAt = body.startAt ? new Date(body.startAt) : current.startAt;
    const endAt = body.endAt ? new Date(body.endAt) : current.endAt;
    // Sự kiện cũ có thể chưa có giờ kết thúc; sửa thì phải đặt, và không bỏ được.
    if (!endAt || body.endAt === null)
      throw new BadRequestException({
        code: "EVENT_END_REQUIRED",
        message: "Hãy chọn thời gian kết thúc của sự kiện",
      });
    this.validateDates(startAt, endAt);
    this.validateFutureStart(startAt);
    const startChanged = startAt.getTime() !== current.startAt.getTime();
    await this.prisma.$transaction(async (tx) => {
      if (startChanged)
        await tx.notification.deleteMany({
          where: {
            type: "EVENT_STARTED",
            actionUrl: eventPath(treeId, eventId),
          },
        });
      const saved = await tx.familyEvent.update({
        where: { id: eventId },
        data: {
          ...(body.title !== undefined ? { title: body.title.trim() } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.description !== undefined
            ? { description: body.description?.trim() || null }
            : {}),
          ...(body.location !== undefined
            ? { location: body.location?.trim() || null }
            : {}),
          ...(body.locationPoint !== undefined
            ? {
                latitude: body.locationPoint?.latitude ?? null,
                longitude: body.locationPoint?.longitude ?? null,
              }
            : {}),
          startAt,
          endAt,
          ...(startChanged ? { notifiedAt: null } : {}),
        },
        include: {
          tree: { select: { name: true } },
          guests: {
            where: { acceptedAt: { not: null }, declinedAt: null },
            select: { email: true, userId: true },
          },
        },
      });
      await this.notifyEventUpdated(tx, current, saved, userId);
    });
    return this.detail(treeId, eventId, userId);
  }

  /**
   * Báo khách đã nhận lời khi tiêu đề, thời gian hoặc địa điểm đổi (thông báo và email).
   * Đổi mô tả, loại sự kiện thì không báo.
   */
  private async notifyEventUpdated(
    tx: Prisma.TransactionClient,
    before: { title: string; startAt: Date; endAt: Date | null; location: string | null },
    after: {
      id: string;
      treeId: string;
      title: string;
      startAt: Date;
      endAt: Date | null;
      location: string | null;
      tree: { name: string };
      guests: Array<{ email: string; userId: string | null }>;
    },
    actorId: string,
  ) {
    const time = (value: Date | null) => (value ? formatDateTime(value) : "Không có");
    const changes = [
      before.title !== after.title && {
        label: "Tên",
        before: before.title,
        after: after.title,
      },
      before.startAt.getTime() !== after.startAt.getTime() && {
        label: "Bắt đầu",
        before: time(before.startAt),
        after: time(after.startAt),
      },
      (before.endAt?.getTime() ?? null) !== (after.endAt?.getTime() ?? null) && {
        label: "Kết thúc",
        before: time(before.endAt),
        after: time(after.endAt),
      },
      (before.location ?? "") !== (after.location ?? "") && {
        label: "Địa điểm",
        before: before.location || "Chưa có",
        after: after.location || "Chưa có",
      },
    ].filter((change): change is { label: string; before: string; after: string } =>
      Boolean(change),
    );
    const guests = after.guests.filter((guest) => guest.userId !== actorId);
    if (!changes.length || !guests.length) return;
    const path = eventPath(after.treeId, after.id);
    const userIds = [
      ...new Set(guests.flatMap((guest) => (guest.userId ? [guest.userId] : []))),
    ];
    if (userIds.length)
      await tx.notification.createMany({
        data: userIds.map((guestUserId) => ({
          userId: guestUserId,
          type: "EVENT_UPDATED",
          sourceType: "FAMILY_TREE",
          sourceName: after.tree.name,
          title: `Sự kiện có thay đổi: ${after.title}`,
          message: changes
            .map((change) => `${change.label}: ${change.before} → ${change.after}`)
            .join(". "),
          actionUrl: path,
        })),
      });
    await this.outbox.enqueue(
      guests.map((guest) =>
        eventUpdatedMail({
          email: guest.email,
          eventTitle: after.title,
          treeName: after.tree.name,
          changes,
          url: webUrl(path),
        }),
      ),
      tx,
    );
  }

  async remove(treeId: string, eventId: string, userId: string) {
    await this.assertManager(treeId, eventId, userId);
    const [media, commentFiles, event] = await Promise.all([
      this.prisma.asset.findMany({
        where: { eventId, source: "EVENT" },
        select: { publicId: true, resourceType: true, isPrivate: true, url: true },
      }),
      // Tệp đính kèm bình luận: xóa theo sự kiện trong DB, file trên Cloudinary dọn ở dưới.
      this.prisma.eventCommentAttachment.findMany({
        where: { comment: { eventId } },
        select: { publicId: true, resourceType: true, url: true },
      }),
      this.prisma.familyEvent.findFirst({
        where: { id: eventId, treeId },
        select: {
          coverPublicId: true,
          title: true,
          startAt: true,
          location: true,
          tree: { select: { name: true } },
          // Người đã từ chối không cần biết sự kiện bị hủy.
          guests: {
            where: { declinedAt: null },
            select: { email: true, userId: true },
          },
        },
      }),
    ]);
    const path = eventPath(treeId, eventId);
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.familyEvent.deleteMany({
        where: { id: eventId, treeId },
      });
      if (!result.count || !event)
        throw new NotFoundException({
          code: "EVENT_NOT_FOUND",
          message: "Không tìm thấy sự kiện",
        });
      // Thông báo cũ trỏ tới trang sự kiện đã xóa: không còn việc gì để làm.
      await tx.notification.updateMany({
        where: { actionUrl: path, readAt: null },
        data: { readAt: new Date() },
      });
      // Sự kiện đã diễn ra thì xóa chỉ là dọn dữ liệu, không báo "hủy".
      if (event.startAt <= new Date()) return;
      const guests = event.guests.filter((guest) => guest.userId !== userId);
      if (!guests.length) return;
      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { name: true },
      });
      const actorName = actor?.name ?? "Người tổ chức";
      const userIds = [
        ...new Set(guests.flatMap((guest) => (guest.userId ? [guest.userId] : []))),
      ];
      if (userIds.length)
        await tx.notification.createMany({
          data: userIds.map((guestUserId) => ({
            userId: guestUserId,
            type: "EVENT_CANCELED",
            sourceType: "FAMILY_TREE",
            sourceName: event.tree.name,
            title: `Sự kiện đã bị hủy: ${event.title}`,
            message: `${actorName} đã hủy sự kiện dự kiến lúc ${formatDateTime(event.startAt)}.`,
            actionUrl: `/trees/${treeId}/timeline`,
          })),
        });
      await this.outbox.enqueue(
        guests.map((guest) =>
          eventCanceledMail({
            email: guest.email,
            eventTitle: event.title,
            treeName: event.tree.name,
            startAt: event.startAt,
            location: event.location,
            canceledByName: actorName,
          }),
        ),
        tx,
      );
    });
    // Dọn file sau khi đã xóa trong DB; lỗi thì chỉ còn sót file trên Cloudinary.
    await destroyStoredFiles(
      [
        ...media,
        ...commentFiles.map((file) => ({ ...file, isPrivate: false })),
        ...(event?.coverPublicId
          ? [
              {
                publicId: event.coverPublicId,
                resourceType: "image",
                isPrivate: false,
                url: "",
              },
            ]
          : []),
      ],
      this.logger,
    );
    return { success: true as const };
  }

  async addGuests(
    treeId: string,
    eventId: string,
    userId: string,
    values: string[],
  ) {
    await this.assertManager(treeId, eventId, userId);
    const event = await this.prisma.familyEvent.findFirst({
      where: { id: eventId, treeId },
      select: {
        id: true,
        title: true,
        startAt: true,
        location: true,
        tree: { select: { name: true } },
      },
    });
    if (!event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    this.assertNotStarted(event.startAt);
    const inviter = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    const emails = [
      ...new Set(
        values.map((email) => email.trim().toLowerCase()).filter(Boolean),
      ),
    ];
    const users = await this.prisma.user.findMany({
      where: { email: { in: emails }, memberships: { some: { treeId } } },
      select: { id: true, email: true },
    });
    const existing = await this.prisma.eventGuest.findMany({
      where: { eventId, userId: { in: users.map((user) => user.id) } },
      select: { userId: true, declinedAt: true },
    });
    const existingUserIds = new Set(existing.map((guest) => guest.userId));
    const invitees = users.filter((user) => !existingUserIds.has(user.id));
    const declinedUserIds = new Set(
      existing
        .filter((guest) => guest.declinedAt)
        .map((guest) => guest.userId),
    );
    const reinvitees = users.filter((user) => declinedUserIds.has(user.id));
    await this.prisma.$transaction(async (tx) => {
      await tx.eventGuest.createMany({
        data: invitees.map((user) => ({
          eventId,
          email: user.email.toLowerCase(),
          userId: user.id,
        })),
        skipDuplicates: true,
      });
      await Promise.all(
        reinvitees.map((user) =>
          tx.eventGuest.updateMany({
            where: { eventId, userId: user.id },
            data: { acceptedAt: null, declinedAt: null, invitedAt: new Date() },
          }),
        ),
      );
      const recipients = [
        ...invitees.map((user) => ({ user, reinvited: false })),
        ...reinvitees.map((user) => ({ user, reinvited: true })),
      ];
      // Xếp hàng cùng giao dịch: lời mời và email cùng được lưu hoặc cùng không.
      await this.outbox.enqueue(
        recipients.map(({ user, reinvited }) =>
          eventInvitationMail({
            email: user.email,
            inviterName: inviter?.name ?? "Người tổ chức",
            eventTitle: event.title,
            treeName: event.tree.name,
            startAt: event.startAt,
            location: event.location,
            reinvited,
            url: webUrl(eventPath(treeId, eventId)),
          }),
        ),
        tx,
      );
      await Promise.all(
        recipients.map(({ user, reinvited }) =>
          tx.notification.create({
            data: {
              userId: user.id,
              type: reinvited
                ? "EVENT_REINVITATION"
                : "EVENT_INVITATION",
              sourceType: "FAMILY_TREE",
              sourceName: event.tree.name,
              title: `Lời mời tham gia sự kiện: ${event.title}`,
              message: "",
              actionUrl: `/trees/${treeId}/events/${eventId}`,
            },
          }),
        ),
      );
    });
    return this.detail(treeId, eventId, userId);
  }

  async acceptGuest(treeId: string, eventId: string, userId: string) {
    await this.treeAccess(treeId, userId);
    const guest = await this.prisma.eventGuest.findFirst({
      where: { eventId, userId, event: { treeId } },
      select: {
        id: true,
        email: true,
        acceptedAt: true,
        user: { select: { name: true } },
        event: {
          select: {
            title: true,
            startAt: true,
            createdById: true,
            tree: { select: { name: true } },
          },
        },
      },
    });
    if (!guest)
      throw new NotFoundException({
        code: "EVENT_INVITATION_NOT_FOUND",
        message: "Không tìm thấy lời mời tham gia sự kiện",
      });
    this.assertNotStarted(guest.event.startAt);
    if (!guest.acceptedAt)
      await this.prisma.$transaction([
        this.prisma.eventGuest.update({
          where: { id: guest.id },
          data: { acceptedAt: new Date(), declinedAt: null },
        }),
        this.prisma.notification.updateMany({
          where: {
            userId,
            actionUrl: `/trees/${treeId}/events/${eventId}`,
          },
          data: { readAt: new Date() },
        }),
        // Chỉ sự kiện có người tổ chức mới có khách mời.
        ...(guest.event.createdById
          ? [
              this.prisma.notification.create({
                data: {
                  userId: guest.event.createdById,
                  type: "EVENT_INVITATION_ACCEPTED",
                  sourceType: "FAMILY_TREE",
                  sourceName: guest.event.tree.name,
                  title: `${guest.user?.name ?? guest.email} đã chấp nhận lời mời tham gia sự kiện: ${guest.event.title}`,
                  message: "",
                  actionUrl: `/trees/${treeId}/events/${eventId}`,
                },
              }),
            ]
          : []),
      ]);
    return this.detail(treeId, eventId, userId);
  }

  async declineGuest(treeId: string, eventId: string, userId: string) {
    await this.treeAccess(treeId, userId);
    const guest = await this.prisma.eventGuest.findFirst({
      where: { eventId, userId, event: { treeId } },
      select: {
        id: true,
        email: true,
        declinedAt: true,
        user: { select: { name: true } },
        event: {
          select: {
            title: true,
            startAt: true,
            createdById: true,
            tree: { select: { name: true } },
          },
        },
      },
    });
    if (!guest)
      throw new NotFoundException({
        code: "EVENT_INVITATION_NOT_FOUND",
        message: "Không tìm thấy lời mời tham gia sự kiện",
      });
    this.assertNotStarted(guest.event.startAt);
    if (!guest.declinedAt)
      await this.prisma.$transaction([
        this.prisma.eventGuest.update({
          where: { id: guest.id },
          data: { acceptedAt: null, declinedAt: new Date() },
        }),
        this.prisma.notification.updateMany({
          where: {
            userId,
            actionUrl: `/trees/${treeId}/events/${eventId}`,
          },
          data: { readAt: new Date() },
        }),
        ...(guest.event.createdById
          ? [
              this.prisma.notification.create({
                data: {
                  userId: guest.event.createdById,
                  type: "EVENT_INVITATION_DECLINED",
                  sourceType: "FAMILY_TREE",
                  sourceName: guest.event.tree.name,
                  title: `${guest.user?.name ?? guest.email} đã từ chối tham gia sự kiện: ${guest.event.title}`,
                  message: "",
                  actionUrl: `/trees/${treeId}/events/${eventId}`,
                },
              }),
            ]
          : []),
      ]);
    return this.detail(treeId, eventId, userId);
  }

  async removeGuest(
    treeId: string,
    eventId: string,
    guestId: string,
    userId: string,
  ) {
    await this.assertManager(treeId, eventId, userId);
    const guest = await this.prisma.eventGuest.findFirst({
      where: { id: guestId, eventId, event: { treeId } },
      select: {
        id: true,
        email: true,
        userId: true,
        acceptedAt: true,
        declinedAt: true,
        event: {
          select: {
            title: true,
            startAt: true,
            tree: { select: { name: true } },
          },
        },
      },
    });
    if (!guest)
      throw new NotFoundException({
        code: "EVENT_GUEST_NOT_FOUND",
        message: "Không tìm thấy người được mời",
      });
    this.assertNotStarted(guest.event.startAt);

    const invitationPending = !guest.acceptedAt && !guest.declinedAt;
    const recipientUserId =
      guest.userId ??
      (
        await this.prisma.user.findUnique({
          where: { email: guest.email.toLowerCase() },
          select: { id: true },
        })
      )?.id;
    await this.prisma.$transaction(async (tx) => {
      await tx.eventGuest.delete({ where: { id: guest.id } });
      if (recipientUserId) {
        const title = invitationPending
          ? `Lời mời đã được thu hồi: ${guest.event.title}`
          : `Bạn đã bị xóa khỏi sự kiện: ${guest.event.title}`;
        await tx.notification.create({
          data: {
            userId: recipientUserId,
            type: invitationPending
              ? "EVENT_INVITATION_REVOKED"
              : "EVENT_GUEST_REMOVED",
            sourceType: "FAMILY_TREE",
            sourceName: guest.event.tree.name,
            title,
            message: "",
            actionUrl: `/trees/${treeId}/events/${eventId}`,
          },
        });
      }
    });
    return { success: true as const };
  }

  private async assertMediaEditable(
    treeId: string,
    eventId: string,
    userId: string,
  ) {
    await this.assertManager(treeId, eventId, userId);
    const event = await this.prisma.familyEvent.findFirst({
      where: { id: eventId, treeId },
    });
    if (!event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    return event;
  }

  /**
   * Tải tư liệu lên sự kiện: mọi thành viên của gia phả, không cần được mời hay đã nhận lời,
   * trước hay sau khi sự kiện diễn ra. Ngày sinh, ngày mất Riêng tư thì chỉ người thấy được sự
   * kiện (không thấy thì 404). Ảnh bìa vẫn chỉ người quản lý sự kiện đổi được.
   */
  private async assertCanUploadMedia(treeId: string, eventId: string, userId: string) {
    const [access, event] = await Promise.all([
      this.access.load(treeId, userId).catch(() => null),
      this.prisma.familyEvent.findFirst({
        where: { id: eventId, treeId },
        select: { milestone: true, personId: true },
      }),
    ]);
    if (!access || !event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    await milestoneOf(this.prisma, access, event);
  }

  async cloudinarySignature(
    treeId: string,
    eventId: string,
    userId: string,
  ): Promise<CloudinarySignature> {
    await this.assertCanUploadMedia(treeId, eventId, userId);
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !secret)
      throw new ServiceUnavailableException({
        code: "CLOUDINARY_NOT_CONFIGURED",
        message: "Cloudinary chưa được cấu hình",
      });
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `family-tree/${treeId}/events/${eventId}`;
    const signature = createHash("sha1")
      .update(`folder=${folder}&timestamp=${timestamp}${secret}`)
      .digest("hex");
    return { cloudName, apiKey, timestamp, signature, folder };
  }

  /** Tư liệu sự kiện cũng là tư liệu của kho lưu trữ (nguồn EVENT). */
  async addMedia(
    treeId: string,
    eventId: string,
    userId: string,
    body: AddEventMediaDto,
  ) {
    await this.assertCanUploadMedia(treeId, eventId, userId);
    const { cloudName } = requireCloudinary();
    // Chỉ nhận file đã tải vào đúng thư mục của sự kiện bằng chữ ký ở `cloudinarySignature`.
    if (
      !body.url.startsWith(`https://res.cloudinary.com/${cloudName}/`) ||
      !body.publicId.startsWith(`family-tree/${treeId}/events/${eventId}/`)
    )
      throw new BadRequestException({
        code: "ASSET_UPLOAD_INVALID",
        message: "Tệp tải lên không hợp lệ. Hãy thử tải lại",
      });
    const now = new Date();
    const asset = await this.prisma.asset.create({
      data: {
        kind: body.type === "IMAGE" ? "IMAGE" : "DOCUMENT",
        source: "EVENT",
        treeId,
        eventId,
        uploadedById: userId,
        title: body.originalName.trim().slice(0, 300),
        url: body.url,
        publicId: body.publicId,
        resourceType: resourceTypeFromUrl(body.url),
        mimeType: body.mimeType ?? null,
        format: body.format ?? null,
        bytes: body.bytes ?? null,
        width: body.width ?? null,
        height: body.height ?? null,
        sortDate: now,
        createdAt: now,
      },
    });
    // Ảnh mới: xếp hàng nhận diện khuôn mặt nếu gia phả đã bật (chạy nền).
    void this.faces?.enqueueAsset(asset);
    return { id: asset.id };
  }

  async setCover(
    treeId: string,
    eventId: string,
    userId: string,
    body: SetEventCoverDto,
  ) {
    const event = await this.assertMediaEditable(treeId, eventId, userId);
    await this.prisma.familyEvent.update({
      where: { id: eventId },
      data: { coverUrl: body.url, coverPublicId: body.publicId },
    });
    if (event.coverPublicId && event.coverPublicId !== body.publicId)
      await this.destroyCloudinaryImage(event.coverPublicId);
    return this.detail(treeId, eventId, userId);
  }

  async removeCover(treeId: string, eventId: string, userId: string) {
    const event = await this.assertMediaEditable(treeId, eventId, userId);
    if (event.coverPublicId) await this.destroyCloudinaryImage(event.coverPublicId);
    await this.prisma.familyEvent.update({
      where: { id: eventId },
      data: { coverUrl: null, coverPublicId: null },
    });
    return this.detail(treeId, eventId, userId);
  }

  async removeMedia(
    treeId: string,
    eventId: string,
    mediaId: string,
    userId: string,
  ) {
    const { event, membership } = await this.accessibleEvent(treeId, eventId, userId);
    const media = await this.prisma.asset.findFirst({
      where: { id: mediaId, eventId, source: "EVENT", treeId },
    });
    if (!media)
      throw new NotFoundException({
        code: "EVENT_MEDIA_NOT_FOUND",
        message: "Không tìm thấy tư liệu",
      });
    // Người quản lý sự kiện xóa được mọi tư liệu; người khác chỉ xóa tư liệu mình tải lên.
    if (
      membership.role !== "OWNER" &&
      event.createdById !== userId &&
      media.uploadedById !== userId
    )
      throw new ForbiddenException({
        code: "EVENT_MEDIA_FORBIDDEN",
        message: "Bạn chỉ xóa được tư liệu do mình tải lên",
      });
    await this.prisma.asset.delete({ where: { id: media.id } });
    await destroyStoredFiles([media], this.logger);
    return { success: true as const };
  }

  private async destroyCloudinaryImage(publicId: string) {
    const config = optionalCloudinary();
    if (config) await destroyAsset(config, publicId, "image");
  }

  async processDueEvents() {
    try {
      const now = new Date();
      // Ngày sinh, ngày mất không có khách mời: không nhắc (nhắc sinh nhật, ngày giỗ ở reminders).
      const due = await this.prisma.familyEvent.findMany({
        where: { notifiedAt: null, startAt: { lte: now }, milestone: null },
        include: {
          tree: {
            select: { name: true },
          },
          guests: {
            where: { acceptedAt: { not: null }, declinedAt: null },
            select: { email: true, userId: true },
          },
        },
        orderBy: { startAt: "asc" },
        take: 25,
      });
      for (const event of due) {
        const acceptedUserIds = [
          ...new Set(
            event.guests.flatMap((guest) =>
              guest.userId ? [guest.userId] : [],
            ),
          ),
        ];
        // Đánh dấu đã nhắc, tạo thông báo và xếp hàng email trong một giao dịch: email lỗi thì hàng
        // đợi gửi lại, không bị mất như khi gửi thẳng sau khi đã đánh dấu.
        await this.prisma.$transaction(async (tx) => {
          const result = await tx.familyEvent.updateMany({
            where: { id: event.id, notifiedAt: null },
            data: { notifiedAt: new Date() },
          });
          if (!result.count) return;
          if (acceptedUserIds.length)
            await tx.notification.createMany({
              data: acceptedUserIds.map((userId) => ({
                userId,
                type: "EVENT_STARTED",
                sourceType: "FAMILY_TREE",
                sourceName: event.tree.name,
                title: `Sự kiện đang diễn ra: ${event.title}`,
                message: "",
                actionUrl: eventPath(event.treeId, event.id),
              })),
              skipDuplicates: true,
            });
          await this.outbox.enqueue(
            event.guests.map((guest) =>
              eventReminderMail({
                email: guest.email,
                eventTitle: event.title,
                treeName: event.tree.name,
                startAt: event.startAt,
                location: event.location,
                url: webUrl(eventPath(event.treeId, event.id)),
              }),
            ),
            tx,
          );
        });
      }

      const ended = await this.prisma.familyEvent.findMany({
        where: {
          endedNotifiedAt: null,
          endAt: { not: null, lte: now },
          milestone: null,
        },
        include: {
          tree: { select: { name: true } },
          guests: {
            where: { acceptedAt: { not: null }, declinedAt: null },
            select: { userId: true },
          },
        },
        orderBy: { endAt: "asc" },
        take: 25,
      });
      for (const event of ended) {
        const acceptedUserIds = [
          ...new Set(
            event.guests.flatMap((guest) =>
              guest.userId ? [guest.userId] : [],
            ),
          ),
        ];
        await this.prisma.$transaction(async (tx) => {
          const result = await tx.familyEvent.updateMany({
            where: { id: event.id, endedNotifiedAt: null },
            data: { endedNotifiedAt: new Date() },
          });
          if (result.count && acceptedUserIds.length)
            await tx.notification.createMany({
              data: acceptedUserIds.map((userId) => ({
                userId,
                type: "EVENT_ENDED",
                sourceType: "FAMILY_TREE",
                sourceName: event.tree.name,
                title: `Sự kiện đã kết thúc: ${event.title}`,
                message: "",
                actionUrl: eventPath(event.treeId, event.id),
              })),
              skipDuplicates: true,
            });
        });
      }
    } catch (error) {
      this.logger.error(
        "Could not process due family events",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Xóa thông báo đã đọc quá 90 ngày, tối đa mỗi giờ một lần. */
  async cleanupNotifications(now = new Date()) {
    if (now.getTime() - this.lastNotificationCleanup < NOTIFICATION_CLEANUP_EVERY_MS) return 0;
    this.lastNotificationCleanup = now.getTime();
    try {
      const result = await this.prisma.notification.deleteMany({
        where: { readAt: { lt: new Date(now.getTime() - READ_NOTIFICATION_TTL_MS) } },
      });
      return result.count;
    } catch (error) {
      this.logger.error(
        "Could not clean up old notifications",
        error instanceof Error ? error.stack : String(error),
      );
      return 0;
    }
  }

  async notifications(userId: string): Promise<NotificationListResponse> {
    const [notifications, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      notifications: notifications.map((item) => ({
        id: item.id,
        type: item.type,
        category: notificationCategory(item.type),
        sourceType: item.sourceType,
        sourceName: item.sourceName,
        title: item.title,
        message: item.message,
        actionUrl: item.actionUrl,
        readAt: iso(item.readAt),
        createdAt: item.createdAt.toISOString(),
      })),
      unreadCount,
    };
  }

  async readNotification(notificationId: string, userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
    if (!result.count)
      throw new NotFoundException({
        code: "NOTIFICATION_NOT_FOUND",
        message: "Không tìm thấy thông báo",
      });
    return { success: true as const };
  }

  async readAllNotifications(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { success: true as const };
  }
}
