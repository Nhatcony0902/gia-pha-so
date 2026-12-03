import { createHash } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  CloudinarySignature,
  FamilyEventDetail,
  NotificationListResponse,
  TimelineEntry,
  TimelineResponse,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { MailService } from "../mail/mail.service.js";
import { summaryInclude, treeSummary } from "../access/tree-summary.js";
import {
  destroyAsset,
  optionalCloudinary,
  requireCloudinary,
  resourceTypeFromUrl,
} from "../../common/cloudinary.js";
import { destroyStoredFiles } from "../archive/assets.service.js";
import { deathDateSolar, fullDateValue } from "@family-tree/shared-types/person";
import { redactPerson } from "../access/person-privacy.js";
import { birthDateOf, deathDateOf } from "../profile/profile-data.js";
import type {
  AddEventMediaDto,
  CreateEventDto,
  SetEventCoverDto,
  UpdateEventDto,
} from "./events.dto.js";

const iso = (value: Date | null) => value?.toISOString() ?? null;

@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  onModuleInit() {
    const initial = setTimeout(() => void this.processDueEvents(), 5_000);
    initial.unref();
    this.timer = setInterval(() => void this.processDueEvents(), 60_000);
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
      select: { createdById: true },
    });
    if (!event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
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

  async timeline(treeId: string, userId: string): Promise<TimelineResponse> {
    const tree = await this.treeAccess(treeId, userId);
    const [events, people] = await Promise.all([
      this.prisma.familyEvent.findMany({
        where: { treeId },
        orderBy: { startAt: "asc" },
      }),
      this.prisma.person.findMany({
        where: { familyTrees: { some: { treeId } } },
        select: {
          id: true,
          fullName: true,
          birthYear: true,
          birthMonth: true,
          birthDay: true,
          birthPlace: true,
          deathCalendar: true,
          deathYear: true,
          deathMonth: true,
          deathDay: true,
          deathLeap: true,
          deathPlace: true,
          avatarUrl: true,
          privateFields: true,
        },
      }),
    ]);
    const entries: TimelineEntry[] = events.map((event) => ({
      id: event.id,
      kind: "EVENT",
      category: event.category,
      title: event.title,
      description: event.description,
      location: event.location,
      imageUrl: event.coverUrl,
      startAt: event.startAt.toISOString(),
      endAt: iso(event.endAt),
      eventId: event.id,
      personId: null,
    }));
    // Dòng thời gian xếp theo ngày nên chỉ có ngày sinh, ngày mất đầy đủ, và không có ngày Riêng tư.
    for (const raw of people) {
      const person = redactPerson(raw, false);
      const birthDate = fullDateValue(birthDateOf(person));
      // Ngày mất âm lịch đủ ngày được đổi sang dương lịch.
      const deathDate = fullDateValue(deathDateSolar(deathDateOf(person)));
      if (birthDate)
        entries.push({
          id: `birth-${person.id}`,
          kind: "BIRTH",
          category: "BIRTH",
          title: person.fullName,
          description: null,
          location: person.birthPlace,
          imageUrl: person.avatarUrl,
          startAt: birthDate.toISOString(),
          endAt: null,
          eventId: null,
          personId: person.id,
        });
      if (deathDate)
        entries.push({
          id: `death-${person.id}`,
          kind: "DEATH",
          category: "DEATH",
          title: person.fullName,
          description: null,
          location: person.deathPlace,
          imageUrl: person.avatarUrl,
          startAt: deathDate.toISOString(),
          endAt: null,
          eventId: null,
          personId: person.id,
        });
    }
    entries.sort((left, right) => left.startAt.localeCompare(right.startAt));
    const summary = treeSummary(tree);
    return {
      tree: summary,
      entries,
      canCreateEvent: summary.canCreateEvent,
    };
  }

  async create(treeId: string, userId: string, body: CreateEventDto) {
    await this.assertCanCreate(treeId, userId);
    const startAt = new Date(body.startAt);
    const endAt = body.endAt ? new Date(body.endAt) : null;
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
        startAt,
        endAt,
      },
    });
    return { id: event.id };
  }

  private async accessibleEvent(
    treeId: string,
    eventId: string,
    userId: string,
  ) {
    const membership = await this.prisma.membership.findUnique({
      where: { treeId_userId: { treeId, userId } },
      select: { role: true },
    });
    if (!membership)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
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
      },
    });
    if (!event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    return { event, membership };
  }

  async detail(
    treeId: string,
    eventId: string,
    userId: string,
  ): Promise<FamilyEventDetail> {
    const { event, membership } = await this.accessibleEvent(
      treeId,
      eventId,
      userId,
    );
    const canManage =
      membership.role === "OWNER" || event.createdBy.id === userId;
    return {
      id: event.id,
      treeId: event.treeId,
      treeName: event.tree.name,
      title: event.title,
      category: event.category,
      description: event.description,
      location: event.location,
      coverUrl: event.coverUrl,
      startAt: event.startAt.toISOString(),
      endAt: iso(event.endAt),
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
      createdBy: event.createdBy,
      guests: event.guests.map((guest) => ({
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
      media: event.media.map((media) => ({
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
      canUploadMedia: canManage,
      myInvitationStatus: (() => {
        const invitation = event.guests.find((guest) => guest.userId === userId);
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
    const endAt =
      body.endAt === null
        ? null
        : body.endAt
          ? new Date(body.endAt)
          : current.endAt;
    this.validateDates(startAt, endAt);
    this.validateFutureStart(startAt);
    const startChanged = startAt.getTime() !== current.startAt.getTime();
    await this.prisma.$transaction(async (tx) => {
      if (startChanged)
        await tx.notification.deleteMany({
          where: {
            type: "EVENT_STARTED",
            actionUrl: `/trees/${treeId}/events/${eventId}`,
          },
        });
      await tx.familyEvent.update({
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
          startAt,
          endAt,
          ...(startChanged ? { notifiedAt: null } : {}),
        },
      });
    });
    return this.detail(treeId, eventId, userId);
  }

  async remove(treeId: string, eventId: string, userId: string) {
    await this.assertManager(treeId, eventId, userId);
    const [media, event] = await Promise.all([
      this.prisma.asset.findMany({
        where: { eventId, source: "EVENT" },
        select: { publicId: true, resourceType: true, isPrivate: true, url: true },
      }),
      this.prisma.familyEvent.findFirst({
        where: { id: eventId, treeId },
        select: { coverPublicId: true },
      }),
    ]);
    const result = await this.prisma.familyEvent.deleteMany({
      where: { id: eventId, treeId },
    });
    if (!result.count)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    // Dọn file sau khi đã xóa trong DB; lỗi thì chỉ còn sót file trên Cloudinary.
    await destroyStoredFiles(
      [
        ...media,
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
        tree: { select: { name: true } },
      },
    });
    if (!event)
      throw new NotFoundException({
        code: "EVENT_NOT_FOUND",
        message: "Không tìm thấy sự kiện",
      });
    this.assertNotStarted(event.startAt);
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
      await Promise.all(
        [
          ...invitees.map((user) => ({ user, reinvited: false })),
          ...reinvitees.map((user) => ({ user, reinvited: true })),
        ].map(({ user, reinvited }) =>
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

  async cloudinarySignature(
    treeId: string,
    eventId: string,
    userId: string,
  ): Promise<CloudinarySignature> {
    await this.assertMediaEditable(treeId, eventId, userId);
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
    await this.assertMediaEditable(treeId, eventId, userId);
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
    await this.assertMediaEditable(treeId, eventId, userId);
    const media = await this.prisma.asset.findFirst({
      where: { id: mediaId, eventId, source: "EVENT", treeId },
    });
    if (!media)
      throw new NotFoundException({
        code: "EVENT_MEDIA_NOT_FOUND",
        message: "Không tìm thấy tư liệu",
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
      const due = await this.prisma.familyEvent.findMany({
        where: { notifiedAt: null, startAt: { lte: now } },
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
        const claimed = await this.prisma.$transaction(async (tx) => {
          const result = await tx.familyEvent.updateMany({
            where: { id: event.id, notifiedAt: null },
            data: { notifiedAt: new Date() },
          });
          if (result.count && acceptedUserIds.length)
            await tx.notification.createMany({
              data: acceptedUserIds.map((userId) => ({
                userId,
                type: "EVENT_STARTED",
                sourceType: "FAMILY_TREE",
                sourceName: event.tree.name,
                title: `Sự kiện đang diễn ra: ${event.title}`,
                message: "",
                actionUrl: `/trees/${event.treeId}/events/${event.id}`,
              })),
              skipDuplicates: true,
            });
          return result;
        });
        if (!claimed.count) continue;
        const url = `${process.env.WEB_ORIGIN ?? "http://localhost:5173"}/trees/${event.treeId}/events/${event.id}`;
        const results = await Promise.allSettled(
          event.guests.map((guest) =>
            this.mail.sendEventReminder({
              email: guest.email,
              eventTitle: event.title,
              treeName: event.tree.name,
              startAt: event.startAt,
              location: event.location,
              url,
            }),
          ),
        );
        const failed = results.filter(
          (result) => result.status === "rejected",
        ).length;
        if (failed)
          this.logger.warn(
            `Could not send ${failed} reminder email(s) for event ${event.id}`,
          );
      }

      const ended = await this.prisma.familyEvent.findMany({
        where: {
          endedNotifiedAt: null,
          endAt: { not: null, lte: now },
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
                actionUrl: `/trees/${event.treeId}/events/${event.id}`,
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

  async notifications(userId: string): Promise<NotificationListResponse> {
    await this.processDueEvents();
    const notifications = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return {
      notifications: notifications.map((item) => ({
        id: item.id,
        type: item.type,
        sourceType: item.sourceType,
        sourceName: item.sourceName,
        title: item.title,
        message: item.message,
        actionUrl: item.actionUrl,
        readAt: iso(item.readAt),
        createdAt: item.createdAt.toISOString(),
      })),
      unreadCount: notifications.filter((item) => !item.readAt).length,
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
