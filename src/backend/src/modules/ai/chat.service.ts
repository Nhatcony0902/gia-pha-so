import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type {
  AiQuotaResponse,
  AiSettings,
  ChatAbout,
  ChatContextResponse,
  ChatConversationDetail,
  ChatConversationListResponse,
  ChatConversationSummary,
  ChatFeedbackValue,
  ChatFile,
  ChatStreamEvent,
} from "@family-tree/shared-types";
import { audit } from "../access/audit.js";
import { forbidden, TreeAccessService } from "../access/tree-access.service.js";
import { PrismaService } from "../database/prisma.service.js";
import {
  AI_CONSENT_REQUIRED,
  AI_SETTINGS_SELECT,
  isAiEnabled,
  snapshotForAi,
  type AiTreeSettings,
} from "./ai-privacy.js";
import { KinshipService } from "../kinship/kinship.service.js";
import {
  MAX_TOOL_ROUNDS,
  runFamilyAgent,
  type AgentEvent,
  type ChatModel,
  type ContentSearcher,
  type FaceLookup,
} from "./agent.js";
import {
  QUESTION_MAX_LENGTH,
  type ChatRequestDto,
  type UpdateAiSettingsDto,
} from "./chat.dto.js";
import {
  HISTORY_SCAN_MESSAGES,
  asPhotoRefs,
  buildHistory,
  cleanTitle,
  titleFrom,
  toStoredMessage,
  toSummary,
  trimHistory,
} from "./chat-history.js";
import { CHAT_IMAGE_MAX_BYTES, decodeChatImage } from "./chat-image.js";
import { CHAT_FILE_MAX_BYTES, CHAT_FILE_MAX_CHARS, decodeChatFile } from "./chat-file.js";
import {
  ChatStore,
  type ChatAnswerInput,
  type ChatStorePort,
  type UsageAttachment,
} from "./chat-store.js";
import { FamilyGraph } from "./family-graph.js";
import { createGemini } from "./gemini.js";
import {
  EMBEDDING_DIMENSIONS,
  PgVectorContentStore,
} from "./pgvector-store.js";
import {
  ADMIN_HINTS,
  classifyGeminiError,
  isAbortError,
  logError,
} from "./retry.js";
import { loadAskData } from "./tree-extras.js";
import { FacesService } from "../faces/faces.service.js";
import { viewerFromAccess, type AskContext } from "./tree-snapshot.js";
import { loadUserGuide, type UserGuide } from "./user-guide.js";
import {
  aboutFromGraph,
  aboutSuggestions,
  aboutTitle,
  resolveAbout,
  toAboutView,
} from "./chat-about.js";

export type ChatAi = {
  model: ChatModel;
  chatModel: string;
  /** Model dùng khi model chính quá tải hoặc hết quota (GEMINI_CHAT_FALLBACK_MODEL). */
  fallbackChatModel?: string;
  /** null: tắt search_content (phương án dự phòng của ADR-0004). */
  contentStore: Pick<PgVectorContentStore, "forTree"> | null;
  /** Hướng dẫn sử dụng cho get_help, đọc một lần từ docs/user-guide. Không có: tắt get_help. */
  guide?: Promise<UserGuide | null>;
  /** Model đọc ảnh, PDF gia phả (GEMINI_EXTRACT_MODEL, Task 21). Không đặt thì dùng model chat. */
  extractModel?: string;
};

/** Free tier chỉ có vài trăm request mỗi ngày cho cả máy chủ, mỗi câu hỏi tốn 2–4 request. */
const DEFAULT_DAILY_LIMIT = 15;
const DEFAULT_DAILY_IMAGE_LIMIT = 10;
const DEFAULT_DAILY_FILE_LIMIT = 5;
/** Số cuộc trò chuyện trả về trong danh sách (mới nhất trước). */
export const CONVERSATION_LIST_LIMIT = 100;
/** Dọn số đếm lượt hỏi cũ tối đa một lần mỗi giờ. */
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
/** Số đếm theo ngày UTC (dayKey), nên hạn mức làm mới lúc 0 giờ UTC hôm sau. */
const resetsAt = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + DAY_MS).toISOString();

export { trimHistory };

const conversationNotFound = () =>
  new NotFoundException({
    code: "CHAT_CONVERSATION_NOT_FOUND",
    message: "Không tìm thấy cuộc trò chuyện",
  });

export function suggestionsFor(hasMe: boolean) {
  return [
    ...(hasMe
      ? [
          "Ông nội tôi là ai?",
          "Tôi có bao nhiêu anh chị em?",
          "Cụ tổ đời đầu là gì của tôi?",
        ]
      : ["Ai là cụ tổ đời đầu của dòng họ?"]),
    "Ai sống thọ nhất trong dòng họ?",
    "Dòng họ có bao nhiêu người, mấy đời?",
    "Sắp tới có ngày giỗ, sinh nhật nào?",
    "Mỗi đời có bao nhiêu người?",
    "Ai có nhiều con nhất trong dòng họ?",
    "Nguồn gốc của dòng họ thế nào?",
  ];
}

/** Lỗi trong lúc stream: đổi thành thông báo cho người dùng, không lộ chi tiết nội bộ. */
export function describeChatError(error: unknown) {
  switch (classifyGeminiError(error)) {
    case "daily_quota":
      return {
        code: "AI_DAILY_QUOTA",
        message:
          "Trợ lý AI đã dùng hết lượt của máy chủ hôm nay. Bạn quay lại vào ngày mai nhé.",
      };
    case "rate_limited":
      return {
        code: "AI_RATE_LIMITED",
        message:
          "Trợ lý AI đang có nhiều người hỏi cùng lúc. Bạn đợi khoảng một phút rồi thử lại nhé.",
      };
    case "overloaded":
      return {
        code: "AI_UNAVAILABLE",
        message:
          "Dịch vụ AI của Google đang quá tải. Bạn thử lại sau ít phút nhé.",
      };
    case "network":
      return {
        code: "AI_NETWORK",
        message:
          "Máy chủ không kết nối được tới dịch vụ AI. Bạn thử lại sau nhé.",
      };
    case "auth":
    case "model_unavailable":
    case "region":
      return {
        code: "AI_MISCONFIGURED",
        message:
          "Trợ lý AI đang bị lỗi cấu hình trên máy chủ. Bạn báo người quản trị giúp mình nhé.",
      };
    default:
      return {
        code: "AI_ERROR",
        message:
          "Trợ lý AI gặp lỗi khi trả lời. Bạn thử lại hoặc hỏi cách khác nhé.",
      };
  }
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private ai: ChatAi | null = null;
  private lastCleanup = 0;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    /** Quyền của người hỏi trên gia phả (thành viên, trường Riêng tư được xem). */
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    /** Lịch sử hội thoại và hạn mức hỏi, lưu trong cơ sở dữ liệu. */
    @Inject(ChatStore) private readonly store: ChatStorePort,
    /** Bộ xưng hô của người hỏi. Không có (test) thì dùng chuẩn Bố / mẹ. */
    @Optional()
    @Inject(KinshipService)
    private readonly kinship?: KinshipService,
    /** Nhận diện khuôn mặt cho ảnh gửi kèm. Không có (test) thì chatbot không nhận diện. */
    @Optional()
    @Inject(FacesService)
    private readonly faces?: FacesService,
  ) {}

  protected isConfigured() {
    return Boolean(process.env.GEMINI_API_KEY);
  }

  /** Dựng client Gemini và chỉ mục pgvector một lần, lúc có câu hỏi đầu tiên. */
  protected createAi(): ChatAi {
    const gemini = createGemini();
    const { embeddingModel, embeddingDimensions, chatModel, fallbackChatModel } =
      gemini.config;
    this.logger.log(
      `Gemini chat=${chatModel} dự phòng=${fallbackChatModel ?? "-"} embedding=${embeddingModel}@${embeddingDimensions}`,
    );
    if (!fallbackChatModel || fallbackChatModel === chatModel)
      this.logger.warn(
        "Chưa đặt GEMINI_CHAT_FALLBACK_MODEL (hoặc trùng model chính): model chính quá tải hay hết hạn mức thì chatbot sẽ báo lỗi.",
      );
    let contentStore: PgVectorContentStore | null = null;
    if (process.env.AI_CONTENT_SEARCH === "off")
      this.logger.log("search_content đang tắt (AI_CONTENT_SEARCH=off)");
    else if (embeddingDimensions !== EMBEDDING_DIMENSIONS)
      this.logger.warn(
        `GEMINI_EMBEDDING_DIMENSIONS=${embeddingDimensions} khác cột pgvector (${EMBEDDING_DIMENSIONS}), tắt search_content`,
      );
    else
      contentStore = new PgVectorContentStore(
        this.prisma,
        gemini.embedder,
        `${embeddingModel}@${embeddingDimensions}`,
      );
    const guide = loadUserGuide(undefined, (message) => this.logger.warn(message)).catch(
      (error: unknown) => {
        this.logger.warn(
          `Không đọc được hướng dẫn sử dụng, tắt get_help: ${error instanceof Error ? error.message : error}`,
        );
        return null;
      },
    );
    return {
      model: gemini.model,
      chatModel: gemini.config.chatModel,
      fallbackChatModel: gemini.config.fallbackChatModel,
      contentStore,
      guide,
      ...(gemini.config.extractModel ? { extractModel: gemini.config.extractModel } : {}),
    };
  }

  private getAi() {
    if (!this.isConfigured())
      throw new ServiceUnavailableException({
        code: "AI_NOT_CONFIGURED",
        message: "Trợ lý AI chưa được bật trên máy chủ (thiếu GEMINI_API_KEY)",
      });
    this.ai ??= this.createAi();
    return this.ai;
  }

  private dailyLimit() {
    const value = Number(process.env.AI_DAILY_QUESTION_LIMIT);
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_DAILY_LIMIT;
  }

  private dailyImageLimit() {
    const raw = process.env.AI_DAILY_IMAGE_LIMIT;
    const value = Number(raw);
    // cho phép đặt 0 để tắt gửi ảnh
    return raw !== undefined &&
      raw !== "" &&
      Number.isFinite(value) &&
      value >= 0
      ? value
      : DEFAULT_DAILY_IMAGE_LIMIT;
  }

  /** Số tệp PDF, Word, TXT gửi kèm mỗi ngày (AI_DAILY_FILE_LIMIT, mặc định 5, 0 để tắt). */
  private dailyFileLimit() {
    const raw = process.env.AI_DAILY_FILE_LIMIT;
    const value = Number(raw);
    return raw !== undefined && raw !== "" && Number.isFinite(value) && value >= 0
      ? Math.floor(value)
      : DEFAULT_DAILY_FILE_LIMIT;
  }

  /** Số vòng gọi tool tối đa mỗi câu hỏi (AI_MAX_TOOL_ROUNDS, 1–10, mặc định 6). */
  private maxToolRounds() {
    const value = Number(process.env.AI_MAX_TOOL_ROUNDS);
    return Number.isInteger(value) && value >= 1 && value <= 10
      ? value
      : MAX_TOOL_ROUNDS;
  }

  /**
   * Cuộc trò chuyện được giữ đến khi chính người dùng xóa. Chỉ dọn số đếm lượt hỏi của những ngày
   * đã qua (không còn dùng tới), tối đa mỗi giờ một lần, chạy nền và không làm hỏng yêu cầu.
   */
  private cleanupOldUsage(now = new Date()) {
    if (now.getTime() - this.lastCleanup < CLEANUP_INTERVAL_MS) return;
    this.lastCleanup = now.getTime();
    // Giữ hôm qua: người dùng ở múi giờ khác vẫn có thể đang ở "hôm qua" theo giờ UTC.
    const yesterday = dayKey(new Date(now.getTime() - DAY_MS));
    void this.store.deleteUsageBefore(yesterday).catch((error: unknown) =>
      this.logger.warn(
        `Không dọn được số đếm lượt hỏi cũ: ${error instanceof Error ? error.message : error}`,
      ),
    );
  }

  /**
   * Trừ một lượt hỏi (và một ảnh hoặc một tệp). Lưu trong DB nên khởi động lại máy chủ không mất
   * số đếm. Cộng trước rồi kiểm, vượt thì trả lại: hai câu gửi cùng lúc không vượt được hạn mức.
   */
  private async consumeQuota(
    userId: string,
    attachment: UsageAttachment,
    now = new Date(),
  ) {
    const day = dayKey(now);
    const limit = this.dailyLimit();
    const imageLimit = this.dailyImageLimit();
    const fileLimit = this.dailyFileLimit();
    const used = await this.store.incrementUsage(userId, day, attachment);
    const overQuestions = used.questions > limit;
    const overImages = attachment === "image" && used.images > imageLimit;
    const overFiles = attachment === "file" && used.files > fileLimit;
    if (!overQuestions && !overImages && !overFiles) return used;
    await this.store.decrementUsage(userId, day, attachment);
    if (overFiles && !overQuestions)
      throw new HttpException(
        {
          code: "AI_FILE_QUOTA_EXCEEDED",
          message:
            fileLimit === 0
              ? "Máy chủ chưa bật gửi kèm tệp."
              : `Bạn đã gửi đủ ${fileLimit} tệp hôm nay. Bạn vẫn hỏi bằng chữ được nhé.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    if (overQuestions)
      throw new HttpException(
        {
          code: "AI_QUOTA_EXCEEDED",
          message: `Bạn đã hỏi đủ ${limit} câu hôm nay. Hẹn bạn ngày mai nhé.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    throw new HttpException(
      {
        code: "AI_IMAGE_QUOTA_EXCEEDED",
        message:
          imageLimit === 0
            ? "Máy chủ chưa bật hỏi bằng ảnh."
            : `Bạn đã gửi đủ ${imageLimit} ảnh hôm nay. Bạn vẫn hỏi bằng chữ được nhé.`,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  /** AI viết giúp (Task 15) dùng chung client Gemini và model dự phòng với chatbot. */
  assistAi() {
    return this.getAi();
  }

  /**
   * Trừ một lượt trong hạn mức hỏi AI hằng ngày (dùng chung với chatbot). `refund` trả lại lượt
   * khi model lỗi, vì người dùng chưa nhận được gì.
   */
  async reserveQuestion(userId: string, attachment: UsageAttachment = null) {
    const now = new Date();
    const used = await this.consumeQuota(userId, attachment, now);
    const day = dayKey(now);
    const limit = this.dailyLimit();
    return {
      remainingToday: Math.max(0, limit - used.questions),
      dailyQuestions: limit,
      resetsAt: resetsAt(day),
      refund: () => this.store.decrementUsage(userId, day, attachment),
    };
  }

  /** Hạn mức hỏi AI hôm nay của tài khoản, không trừ lượt (hiện trong khung AI viết giúp). */
  async questionQuota(userId: string, now = new Date()): Promise<AiQuotaResponse> {
    const day = dayKey(now);
    const used = await this.store.usage(userId, day);
    const limit = this.dailyLimit();
    return {
      remainingToday: Math.max(0, limit - used.questions),
      dailyQuestions: limit,
      resetsAt: resetsAt(day),
    };
  }

  /** Chỉ thành viên gia phả mới hỏi được. Người ngoài nhận 404 như TreesService để không lộ gia phả. */
  private async askContext(
    treeId: string,
    userId: string,
  ): Promise<AskContext> {
    // TreeAccessService trả 404 cho người ngoài, và tính quyền xem trường Riêng tư theo đúng
    // quy tắc của trang hồ sơ (chính chủ, chủ dòng họ, người quản lý nhánh).
    const access = await this.access.load(treeId, userId);
    return {
      treeId,
      userId,
      mePersonId: access.membership.personId,
      kinship: (await this.kinship?.overridesFor(userId)) ?? {},
      viewer: viewerFromAccess(access),
    };
  }

  /** Cuộc trò chuyện của chính người này trong gia phả này, không thì 404. */
  private async ownConversation(treeId: string, userId: string, id: string) {
    const conversation = await this.store.findConversation(treeId, userId, id);
    if (!conversation) throw conversationNotFound();
    return conversation;
  }

  // ── Đồng ý dùng AI (LMS-023, ADR-0008) ─────────────────────────────────────

  /** Cài đặt AI của gia phả. */
  aiSettings(treeId: string): Promise<AiTreeSettings> {
    return this.prisma.familyTree.findUniqueOrThrow({
      where: { id: treeId },
      select: AI_SETTINGS_SELECT,
    });
  }

  /**
   * Gia phả chưa được trưởng họ bật AI thì 403 AI_CONSENT_REQUIRED, chưa gửi gì sang Gemini.
   * Mọi tính năng AI đọc dữ liệu một gia phả (chat, viết giúp, tóm tắt nhánh, đọc ảnh gia phả)
   * gọi hàm này sau khi kiểm tra thành viên và trước khi trừ lượt. Trả về cài đặt để ẩn chi tiết
   * người còn sống (snapshotForAi).
   */
  async requireAiEnabled(treeId: string) {
    const settings = await this.aiSettings(treeId);
    if (!isAiEnabled(settings))
      throw forbidden(AI_CONSENT_REQUIRED.code, AI_CONSENT_REQUIRED.message);
    return settings;
  }

  private static settingsView(tree: AiTreeSettings, isOwner: boolean): AiSettings {
    return {
      enabled: isAiEnabled(tree),
      enabledAt: tree.aiEnabledAt?.toISOString() ?? null,
      shareLivingDetails: tree.aiShareLivingDetails,
      canManage: isOwner,
    };
  }

  /**
   * Trưởng họ bật/tắt AI cho gia phả. Bật là đồng ý gửi dữ liệu gia phả sang Gemini.
   * Tắt thì xóa embedding của mọi người trong gia phả (đã tạo từ dữ liệu gửi đi).
   */
  async updateSettings(
    treeId: string,
    userId: string,
    body: UpdateAiSettingsDto,
  ): Promise<AiSettings> {
    const membership = await this.access.membership(treeId, userId);
    if (membership.role !== "OWNER")
      throw forbidden(
        "AI_SETTINGS_FORBIDDEN",
        "Chỉ trưởng họ (chủ gia phả) mới bật hoặc tắt được trợ lý AI",
      );
    const current = await this.aiSettings(treeId);
    const share =
      body.shareLivingDetails === undefined
        ? {}
        : { aiShareLivingDetails: body.shareLivingDetails };
    // Đang bật mà chỉ đổi tùy chọn thì giữ nguyên thời điểm và người đã đồng ý.
    const consent = !body.enabled
      ? { aiEnabledAt: null, aiEnabledById: null }
      : current.aiEnabledAt
        ? {}
        : { aiEnabledAt: new Date(), aiEnabledById: userId };
    const tree = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.familyTree.update({
        where: { id: treeId },
        data: { ...consent, ...share },
        select: AI_SETTINGS_SELECT,
      });
      if (!body.enabled)
        await tx.$executeRaw`
          DELETE FROM "PersonEmbedding"
          WHERE "personId" IN (SELECT "personId" FROM "FamilyTreePerson" WHERE "treeId" = ${treeId})`;
      if (
        isAiEnabled(current) !== isAiEnabled(updated) ||
        current.aiShareLivingDetails !== updated.aiShareLivingDetails
      )
        await audit(tx, {
          treeId,
          actorId: userId,
          action: "AI_SETTINGS_UPDATED",
          entityType: "TREE",
          entityId: treeId,
          details: {
            enabled: isAiEnabled(updated),
            shareLivingDetails: updated.aiShareLivingDetails,
          },
        });
      return updated;
    });
    this.logger.log(
      `ai settings tree=${treeId} by=${userId} enabled=${body.enabled} shareLiving=${tree.aiShareLivingDetails}`,
    );
    return ChatService.settingsView(tree, true);
  }

  async context(
    treeId: string,
    userId: string,
    aboutRequest: ChatAbout | null = null,
  ): Promise<ChatContextResponse> {
    const context = await this.askContext(treeId, userId);
    const day = dayKey(new Date());
    const [tree, me, used, about] = await Promise.all([
      this.prisma.familyTree.findUniqueOrThrow({
        where: { id: treeId },
        select: { name: true, ...AI_SETTINGS_SELECT },
      }),
      context.mePersonId
        ? this.prisma.person.findUnique({
            where: { id: context.mePersonId },
            select: { id: true, fullName: true },
          })
        : null,
      this.store.usage(userId, day),
      aboutRequest
        ? resolveAbout(this.prisma, treeId, aboutRequest, context.mePersonId)
        : null,
    ]);
    const limit = this.dailyLimit();
    const imageLimit = this.dailyImageLimit();
    const fileLimit = this.dailyFileLimit();
    return {
      treeName: tree.name,
      available: this.isConfigured(),
      ai: ChatService.settingsView(tree, context.viewer?.role === "OWNER"),
      me: me ? { personId: me.id, name: me.fullName } : null,
      about: about ? toAboutView(about) : null,
      suggestions: about
        ? aboutSuggestions(about, Boolean(me))
        : suggestionsFor(Boolean(me)),
      limits: {
        questionMaxLength: QUESTION_MAX_LENGTH,
        dailyQuestions: limit,
        remainingToday: Math.max(0, limit - used.questions),
        resetsAt: resetsAt(day),
        imageMaxBytes: CHAT_IMAGE_MAX_BYTES,
        dailyImages: imageLimit,
        remainingImagesToday: Math.max(0, imageLimit - used.images),
        fileMaxBytes: CHAT_FILE_MAX_BYTES,
        fileMaxChars: CHAT_FILE_MAX_CHARS,
        dailyFiles: fileLimit,
        remainingFilesToday: Math.max(0, fileLimit - (used.files ?? 0)),
      },
    };
  }

  // ── Lịch sử hội thoại ─────────────────────────────────────────────────────

  async listConversations(
    treeId: string,
    userId: string,
  ): Promise<ChatConversationListResponse> {
    await this.access.membership(treeId, userId);
    const rows = await this.store.listConversations(treeId, userId, CONVERSATION_LIST_LIMIT);
    return { conversations: rows.map(toSummary) };
  }

  async getConversation(
    treeId: string,
    userId: string,
    id: string,
  ): Promise<ChatConversationDetail> {
    await this.access.membership(treeId, userId);
    const conversation = await this.ownConversation(treeId, userId, id);
    const messages = await this.store.messages(conversation.id);
    const stored = messages.map(toStoredMessage);
    const refs = messages.flatMap((row) => asPhotoRefs(row.photos));
    if (refs.length && this.faces) {
      // Ảnh có mặt người được nhận ra: chỉ ảnh còn xem được, tính lại quyền mỗi lần mở.
      const photos = await this.faces.resolveChatPhotos(treeId, userId, refs);
      const keyOf = (ref: { assetId: string; personId: string }) => `${ref.assetId}:${ref.personId}`;
      const visible = new Map(photos.map((photo) => [keyOf(photo), photo]));
      messages.forEach((row, index) => {
        const list = asPhotoRefs(row.photos).flatMap((ref) => visible.get(keyOf(ref)) ?? []);
        if (list.length) stored[index] = { ...stored[index]!, photos: list };
      });
    }
    return { ...toSummary(conversation), messages: stored };
  }

  async renameConversation(
    treeId: string,
    userId: string,
    id: string,
    title: string,
  ): Promise<ChatConversationSummary> {
    await this.access.membership(treeId, userId);
    const conversation = await this.ownConversation(treeId, userId, id);
    const clean = cleanTitle(title);
    if (!clean)
      throw new HttpException(
        { code: "VALIDATION_ERROR", message: "Bạn chưa nhập tên cuộc trò chuyện" },
        HttpStatus.BAD_REQUEST,
      );
    return toSummary(await this.store.renameConversation(conversation.id, clean));
  }

  async deleteConversation(treeId: string, userId: string, id: string) {
    await this.access.membership(treeId, userId);
    const conversation = await this.ownConversation(treeId, userId, id);
    await this.store.deleteConversation(conversation.id);
  }

  /** 👍 / 👎 cho một câu trả lời đã xong của chính mình. null là bỏ phản hồi. */
  async setFeedback(
    treeId: string,
    userId: string,
    messageId: string,
    value: ChatFeedbackValue | null,
  ) {
    await this.access.membership(treeId, userId);
    const answer = await this.store.findAnswer(treeId, userId, messageId);
    if (!answer)
      throw new NotFoundException({
        code: "CHAT_MESSAGE_NOT_FOUND",
        message: "Không tìm thấy câu trả lời",
      });
    if (answer.status !== "DONE")
      throw new HttpException(
        {
          code: "CHAT_FEEDBACK_NOT_ALLOWED",
          message: "Chỉ đánh giá được câu trả lời đã hoàn tất",
        },
        HttpStatus.BAD_REQUEST,
      );
    await this.store.setFeedback(
      answer.id,
      value === "up" ? "UP" : value === "down" ? "DOWN" : null,
    );
    return { id: answer.id, feedback: value };
  }

  // ── Hỏi ───────────────────────────────────────────────────────────────────

  /**
   * Kiểm tra cấu hình, quyền, cuộc trò chuyện, hạn mức, tải dữ liệu dòng họ và lưu câu hỏi.
   * Lỗi ở bước này vẫn trả JSON thường (chưa mở stream). Trả về hàm `run` để controller chạy
   * trong luồng SSE; `run` lưu câu trả lời (xong, lỗi hoặc bị dừng) trước khi kết thúc.
   */
  async prepare(treeId: string, userId: string, request: ChatRequestDto) {
    const ai = this.getAi();
    const context = await this.askContext(treeId, userId);
    const settings = await this.requireAiEnabled(treeId);
    const question = request.question.trim();
    if (!question)
      throw new HttpException(
        { code: "VALIDATION_ERROR", message: "Bạn chưa nhập câu hỏi" },
        HttpStatus.BAD_REQUEST,
      );
    if (request.image && request.file)
      throw new HttpException(
        { code: "VALIDATION_ERROR", message: "Mỗi câu hỏi chỉ gửi kèm một ảnh hoặc một tệp" },
        HttpStatus.BAD_REQUEST,
      );
    // Kiểm tra ảnh, tệp trước khi trừ hạn mức: tệp hỏng không làm mất lượt hỏi.
    const image = request.image ? decodeChatImage(request.image) : null;
    const file = request.file ? decodeChatFile(request.file as ChatFile) : null;
    const existing = request.conversationId
      ? await this.ownConversation(treeId, userId, request.conversationId)
      : null;
    await this.consumeQuota(userId, image ? "image" : file ? "file" : null);
    this.cleanupOldUsage();
    // Hỏi lại câu bị lỗi / bị dừng: bỏ cặp cũ để lịch sử không có hai câu giống nhau.
    if (existing && request.retryOf)
      await this.store.deleteQuestion(existing.id, request.retryOf);
    // Ngữ cảnh lấy từ DB, không nhận từ client.
    const history = existing
      ? buildHistory(await this.store.messages(existing.id, HISTORY_SCAN_MESSAGES))
      : [];
    const data = await loadAskData(this.prisma, context);
    // Ẩn chi tiết người còn sống trước khi dữ liệu tới bất kỳ tool hay embedding nào (ADR-0008).
    const graph = new FamilyGraph(
      snapshotForAi(data.snapshot, settings, context.mePersonId),
      data.context,
    );
    const about = aboutFromGraph(graph, request.about);
    const conversation =
      existing ??
      (await this.store.createConversation(treeId, userId, titleFrom(aboutTitle(question, about))));
    const questionId = randomUUID();
    const answerId = randomUUID();
    await this.store.addQuestion({
      id: questionId,
      conversationId: conversation.id,
      text: question,
      hasImage: Boolean(image),
      fileName: file?.name ?? null,
    });
    const saveAnswer = async (answer: Omit<ChatAnswerInput, "id" | "conversationId" | "replyToId">) => {
      try {
        await this.store.addAnswer({
          ...answer,
          id: answerId,
          conversationId: conversation.id,
          replyToId: questionId,
        });
      } catch (error) {
        // Câu hỏi đã bị xóa (hỏi lại, xóa cuộc trò chuyện) trong lúc đang trả lời: bỏ qua.
        this.logger.warn(
          `Không lưu được câu trả lời ${answerId}: ${error instanceof Error ? error.message : error}`,
        );
      }
    };

    return {
      conversationId: conversation.id,
      run: async (
        emit: (event: ChatStreamEvent) => void,
        signal: AbortSignal,
      ) => {
        const started = Date.now();
        emit({
          type: "start",
          conversationId: conversation.id,
          title: conversation.title,
          questionId,
          answerId,
        });
        // Phần chữ đã hiện cho người dùng, để lưu lại nếu họ dừng giữa chừng.
        let partial = "";
        const onEvent = (event: AgentEvent) => {
          if (event.type === "delta") partial += event.text;
          // Sau khi người dùng dừng, agent vẫn phát "discard" lúc hủy lượt gọi model, nhưng
          // trình duyệt đã ngừng đọc nên vẫn hiện phần chữ cũ: giữ lại để lưu đúng như đã thấy.
          else if (event.type === "discard" && !signal.aborted) partial = "";
          emit(event);
        };
        let contentIndex: ContentSearcher | null = null;
        if (ai.contentStore)
          try {
            contentIndex = await ai.contentStore.forTree(graph);
          } catch (error) {
            // Embedding lỗi thì vẫn trả lời bằng các tool còn lại (phương án dự phòng ADR-0004).
            this.logger.warn(
              `Không đồng bộ được embedding cho gia phả ${treeId}: ${error instanceof Error ? error.message : error}`,
            );
          }
        let faces: FaceLookup | null = null;
        if (image && this.faces)
          try {
            faces = this.faces.chatTool(treeId, userId, Buffer.from(image.data, "base64"));
          } catch (error) {
            this.logger.warn(
              `Không dùng được nhận diện khuôn mặt cho gia phả ${treeId}: ${error instanceof Error ? error.message : error}`,
            );
          }
        let result: Awaited<ReturnType<typeof runFamilyAgent>>;
        try {
          result = await runFamilyAgent({
            model: ai.model,
            modelName: ai.chatModel,
            fallbackModelName: ai.fallbackChatModel,
            maxToolRounds: this.maxToolRounds(),
            onRetry: (message) => this.logger.warn(message),
            graph,
            contentIndex,
            guide: (await ai.guide) ?? null,
            about,
            question,
            history,
            image,
            file,
            faces,
            onEvent,
            signal,
          });
        } catch (error) {
          if (signal.aborted || isAbortError(error)) {
            this.logger.log(`chat tree=${treeId} người dùng dừng giữa chừng`);
            await saveAnswer({ status: "STOPPED", text: partial.trim() });
          } else {
            // Không ghi câu hỏi vào log, chỉ ghi lỗi và việc cần làm.
            const kind = classifyGeminiError(error);
            this.logger.error(
              `chat tree=${treeId} lỗi ${kind} (model ${ai.chatModel}${ai.fallbackChatModel ? `, dự phòng ${ai.fallbackChatModel}` : ""}) sau ${Date.now() - started}ms: ${logError(error)}`,
            );
            this.logger.error(`→ Cách xử lý: ${ADMIN_HINTS[kind]}`);
            await saveAnswer({
              status: "ERROR",
              text: describeChatError(error).message,
            });
          }
          throw error;
        }
        await saveAnswer({
          status: "DONE",
          text: result.answer,
          persons: result.persons,
          ...(result.choices?.length ? { choices: result.choices } : {}),
          // Chỉ lưu tham chiếu: đường dẫn và quyền xem tính lại khi mở lại cuộc trò chuyện.
          ...(result.photos?.length
            ? { photos: result.photos.map(({ assetId, personId }) => ({ assetId, personId })) }
            : {}),
          model: result.model,
          inputTokens: result.tokens.input,
          outputTokens: result.tokens.output,
        });
        if (result.stopReason !== "answered" && result.stopReason !== "clarify")
          this.logger.warn(
            `chat tree=${treeId} dừng vì ${result.stopReason} sau ${result.rounds} vòng (tools=${result.trace.map((t) => t.name).join(",") || "-"})`,
          );
        this.logger.log(
          `chat tree=${treeId} image=${image ? `${Math.round(image.bytes / 1024)}KB` : "-"}${file ? ` file=${file.kind}:${Math.round(file.bytes / 1024)}KB` : ""} rounds=${result.rounds} tools=${result.trace.map((t) => t.name).join(",") || "-"} tokens=${result.tokens.input}+${result.tokens.output}${result.retries ? ` retries=${result.retries}` : ""}${result.model !== ai.chatModel ? ` model=${result.model}` : ""} ${Date.now() - started}ms`,
        );
        return result;
      },
    };
  }
}
