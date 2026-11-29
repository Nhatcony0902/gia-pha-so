import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  BiographyDraftResponse,
  BiographyStyle,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { isAiEnabled, snapshotForAi } from "./ai-privacy.js";
import {
  biographyFacts,
  checkDraft,
  generateBiographyText,
  type TextModel,
} from "./biography.js";
import { describeChatError } from "./chat.service.js";
import { FamilyGraph } from "./family-graph.js";
import { createGemini } from "./gemini.js";
import { loadTreeSnapshot } from "./tree-snapshot.js";

export type BiographyAi = {
  model: TextModel;
  chatModel: string;
  fallbackChatModel?: string;
};

const DEFAULT_DAILY_LIMIT = 20;
const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/**
 * AI viết bản nháp tiểu sử (LMS-015). Chỉ Admin (người được ghi hồ sơ) gọi được, gia phả phải
 * đã bật AI (LMS-023). Bản nháp không được lưu ở đây: người dùng sửa rồi lưu qua API sửa Person.
 */
@Injectable()
export class BiographyService {
  private readonly logger = new Logger(BiographyService.name);
  private ai: BiographyAi | null = null;
  /** Số bản nháp mỗi ngày theo user, trong bộ nhớ như hạn mức chat (ADR-0001). */
  private readonly usage = new Map<string, { day: string; count: number }>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  protected isConfigured() {
    return Boolean(process.env.GEMINI_API_KEY);
  }

  protected createAi(): BiographyAi {
    const gemini = createGemini();
    return {
      model: gemini.model,
      chatModel: gemini.config.chatModel,
      fallbackChatModel: gemini.config.fallbackChatModel,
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
    const value = Number(process.env.AI_DAILY_BIOGRAPHY_LIMIT);
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_DAILY_LIMIT;
  }

  private remaining(userId: string, now = new Date()) {
    const entry = this.usage.get(userId);
    const used = entry?.day === dayKey(now) ? entry.count : 0;
    return Math.max(0, this.dailyLimit() - used);
  }

  private consume(userId: string, now = new Date()) {
    const left = this.remaining(userId, now);
    if (left <= 0)
      throw new HttpException(
        {
          code: "AI_QUOTA_EXCEEDED",
          message: `Bạn đã nhờ AI viết đủ ${this.dailyLimit()} bản nháp hôm nay. Hẹn bạn ngày mai nhé.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    this.usage.set(userId, {
      day: dayKey(now),
      count: this.dailyLimit() - left + 1,
    });
  }

  /** Quyền giống sửa hồ sơ: người ngoài 404, chưa phải Admin 403 (Editor đi qua duyệt, LMS-011). */
  private async assertCanWrite(treeId: string, userId: string) {
    const membership = await this.prisma.membership.findUnique({
      where: { treeId_userId: { treeId, userId } },
      select: { personId: true, role: true },
    });
    if (!membership)
      throw new NotFoundException({
        code: "TREE_NOT_FOUND",
        message: "Không tìm thấy gia phả",
      });
    if (membership.role !== "ADMIN")
      throw new ForbiddenException({
        code: "TREE_WRITE_FORBIDDEN",
        message: "Bạn chỉ có quyền xem gia phả này",
      });
    return membership;
  }

  async draft(
    treeId: string,
    personId: string,
    userId: string,
    style: BiographyStyle,
  ): Promise<BiographyDraftResponse> {
    const ai = this.getAi();
    const membership = await this.assertCanWrite(treeId, userId);
    const settings = await this.prisma.familyTree.findUniqueOrThrow({
      where: { id: treeId },
      select: { aiEnabledAt: true, aiShareLivingDetails: true },
    });
    if (!isAiEnabled(settings))
      throw new ForbiddenException({
        code: "AI_CONSENT_REQUIRED",
        message:
          "Admin của gia phả chưa bật trợ lý AI, nên dữ liệu chưa được gửi sang dịch vụ AI.",
      });
    const inTree = await this.prisma.familyTreePerson.findUnique({
      where: { treeId_personId: { treeId, personId } },
      select: { personId: true },
    });
    if (!inTree)
      throw new NotFoundException({
        code: "PERSON_NOT_FOUND",
        message: "Không tìm thấy thành viên trong gia phả",
      });

    // Ẩn chi tiết người còn sống trước khi dựng dữ kiện (ADR-0008).
    const graph = new FamilyGraph(
      snapshotForAi(
        await loadTreeSnapshot(this.prisma, treeId),
        settings,
        membership.personId,
      ),
      { treeId, userId, mePersonId: membership.personId },
    );
    const facts = biographyFacts(graph, personId);
    this.consume(userId);
    const started = Date.now();
    let result: Awaited<ReturnType<typeof generateBiographyText>>;
    try {
      result = await generateBiographyText({
        model: ai.model,
        modelName: ai.chatModel,
        fallbackModelName: ai.fallbackChatModel,
        style,
        facts,
        onRetry: (message) => this.logger.warn(message),
      });
    } catch (error) {
      this.logger.error(
        `biography tree=${treeId} person=${personId} lỗi: ${error instanceof Error ? error.message : error}`,
      );
      const { code, message } = describeChatError(error);
      throw new HttpException(
        { code, message: message.replace("khi trả lời", "khi viết") },
        (error as { status?: number }).status === 429
          ? HttpStatus.TOO_MANY_REQUESTS
          : HttpStatus.BAD_GATEWAY,
      );
    }
    const warnings = checkDraft(result.text, facts);
    this.logger.log(
      `biography tree=${treeId} person=${personId} style=${style} chars=${result.text.length} warnings=${warnings.length}${result.model !== ai.chatModel ? ` model=${result.model}` : ""} ${Date.now() - started}ms`,
    );
    return {
      style,
      text: result.text,
      warnings,
      detailsHidden: Boolean(facts.detailsHidden),
      remainingToday: this.remaining(userId),
    };
  }
}
