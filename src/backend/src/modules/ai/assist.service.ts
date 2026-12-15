import {
  BadRequestException,
  BadGatewayException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  AiAssistRequest,
  AiAssistResponse,
  AiBranchSummaryRequest,
} from "@family-tree/shared-types";
import { OWNER_ONLY, TreeAccessService } from "../access/tree-access.service.js";
import { PrismaService } from "../database/prisma.service.js";
import type { ChatModel } from "./agent.js";
import { snapshotForAi } from "./ai-privacy.js";
import { biographyFacts, branchFacts, eventFacts, treeFacts } from "./assist-tree.js";
import {
  AssistInputError,
  BRANCH_SUMMARY_SPEC,
  buildAssistPrompt,
  cleanAssistOutput,
  type AssistPrompt,
} from "./assist.js";
import { checkDraft } from "./biography-check.js";
import { ChatService, describeChatError } from "./chat.service.js";
import { FamilyGraph } from "./family-graph.js";
import {
  ADMIN_HINTS,
  WEB_RETRY,
  classifyGeminiError,
  logError,
  streamWithTimeout,
  withModelFallback,
} from "./retry.js";
import { loadTreeSnapshot, viewerFromAccess } from "./tree-snapshot.js";

/**
 * Gọi model một lượt (không tool) và gom chữ trả về. Bỏ phần "thought". Mỗi bước chờ tối đa
 * `timeoutMs`, quá hạn thì ném GeminiTimeoutError để withModelFallback thử lại (LMS-016).
 */
export async function generateText(
  model: ChatModel,
  modelName: string,
  prompt: AssistPrompt,
  timeoutMs: number | undefined = WEB_RETRY.timeoutMs,
) {
  let text = "";
  await streamWithTimeout(
    (abortSignal) =>
      model.generateContentStream({
        model: modelName,
        contents: [{ role: "user", parts: [{ text: prompt.userText }] }],
        config: {
          systemInstruction: prompt.systemInstruction,
          temperature: prompt.temperature,
          abortSignal,
        },
      }),
    (chunk) => {
      for (const part of chunk.candidates?.[0]?.content?.parts ?? [])
        if (part.text && !part.thought) text += part.text;
    },
    timeoutMs,
  );
  return text;
}

/** Quyền của người hỏi trên gia phả, phần AI viết giúp cần. */
export type AssistAccess = {
  isOwner: boolean;
  inTree(personId: string): boolean;
  canEditProfile(personId: string): boolean;
};

/** Dữ liệu gia phả đã lọc theo quyền xem của người hỏi. */
export type AssistTreeData = {
  access: AssistAccess;
  graph: FamilyGraph;
  tree: { originPlace: string | null; originStory: string | null };
};

const notInTree = () =>
  new NotFoundException({ code: "PERSON_NOT_FOUND", message: "Không tìm thấy thành viên trong gia phả" });

/**
 * AI viết giúp (Task 15–17). Cần đăng nhập; mỗi lần trừ một lượt trong hạn mức hỏi AI hằng ngày
 * của tài khoản (chung với chatbot), model lỗi thì trả lại lượt. Thường chỉ dùng thông tin client
 * gửi kèm; khi có `person` (tiểu sử), `tree` (giới thiệu, nguồn gốc) hoặc khi tóm tắt nhánh thì
 * đọc thêm dữ liệu gia phả theo quyền xem của người hỏi. Không ghi nội dung vào log.
 */
@Injectable()
export class AssistService {
  private readonly logger = new Logger(AssistService.name);

  constructor(
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /** Người ngoài gia phả nhận 404 (TreeAccessService), như mọi API của gia phả. */
  protected async treeData(userId: string, treeId: string): Promise<AssistTreeData> {
    const access = await this.access.load(treeId, userId);
    // Đọc dữ liệu gia phả để gửi sang AI: trưởng họ phải đã bật AI (LMS-023).
    const settings = await this.chat.requireAiEnabled(treeId);
    const viewer = viewerFromAccess(access);
    const [loaded, tree] = await Promise.all([
      loadTreeSnapshot(this.prisma, treeId, viewer),
      this.prisma.familyTree.findUniqueOrThrow({
        where: { id: treeId },
        select: { originPlace: true, originStory: true },
      }),
    ]);
    // Ẩn chi tiết người còn sống theo cài đặt của gia phả (ADR-0008).
    const snapshot = snapshotForAi(loaded, settings, access.membership.personId);
    const graph = new FamilyGraph(snapshot, {
      treeId,
      userId,
      mePersonId: access.membership.personId,
      viewer,
    });
    return { access, graph, tree };
  }

  /**
   * Dữ liệu gia phả cho ô đang viết, kiểm quyền trước khi trừ lượt. `detailsHidden`: người được
   * viết tiểu sử còn sống và dòng họ không chia sẻ chi tiết với AI (ADR-0008).
   */
  private async factsFor(
    userId: string,
    request: AiAssistRequest,
  ): Promise<{ facts: string[]; detailsHidden?: boolean }> {
    if (request.person) {
      if (request.field !== "biography")
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Chỉ ô tiểu sử mới dùng được dữ liệu của một người.",
        });
      const { access, graph } = await this.treeData(userId, request.person.treeId);
      if (!access.inTree(request.person.personId)) throw notInTree();
      // Bản nháp chỉ để điền vào form sửa hồ sơ.
      if (!access.canEditProfile(request.person.personId))
        throw new ForbiddenException({
          code: "PROFILE_EDIT_FORBIDDEN",
          message: "Bạn không sửa được hồ sơ này nên không soạn được tiểu sử cho nó.",
        });
      return {
        facts: biographyFacts(graph, request.person.personId),
        detailsHidden: Boolean(graph.person(request.person.personId).detailsHidden),
      };
    }
    if (request.tree) {
      if (request.field !== "treeDescription" && request.field !== "originStory")
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Chỉ ô giới thiệu và nguồn gốc dòng họ mới dùng được dữ liệu cả dòng họ.",
        });
      const { access, graph, tree } = await this.treeData(userId, request.tree.treeId);
      // Trang Tổng quan chỉ trưởng họ sửa được.
      if (!access.isOwner)
        throw new ForbiddenException({ code: "TREE_OWNER_REQUIRED", message: OWNER_ONLY });
      return { facts: treeFacts(graph, tree) };
    }
    if (request.event) {
      if (request.field !== "eventDescription")
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Chỉ ô mô tả sự kiện mới dùng được dữ liệu sự kiện.",
        });
      // Thành viên nào cũng xem được các dữ liệu này (trang Sự kiện, Hỏi đáp AI), đã lọc theo quyền.
      const { graph } = await this.treeData(userId, request.event.treeId);
      return {
        facts: eventFacts(graph, {
          title: request.context?.title ?? "",
          description: request.text ?? "",
          category: request.event.category ?? null,
          start: request.event.startAt ?? null,
          eventId: request.event.eventId ?? null,
        }),
      };
    }
    return { facts: [] };
  }

  /** Số lượt còn lại hôm nay, để khung AI viết giúp hiện ngay khi mở (không trừ lượt). */
  quota(userId: string) {
    return this.chat.questionQuota(userId);
  }

  async assist(userId: string, request: AiAssistRequest): Promise<AiAssistResponse> {
    // Đọc dữ liệu trước khi trừ lượt: không có quyền thì không mất lượt.
    const { facts, detailsHidden } = await this.factsFor(userId, request);
    const prompt = this.prompt(() => buildAssistPrompt(request, facts));
    const source = request.person
      ? " (dữ liệu một người)"
      : request.tree
        ? " (dữ liệu dòng họ)"
        : request.event
          ? ` (dữ liệu sự kiện, ${facts.length} dữ kiện)`
          : "";
    const result = await this.generate(
      userId,
      prompt,
      `assist field=${request.field} action=${request.action}${request.style ? ` style=${request.style}` : ""}${source}`,
    );
    if (request.field !== "biography") return result;
    // Tiểu sử (LMS-015): năm, tên riêng không có trong dữ liệu đã gửi thì cảnh báo để kiểm tra.
    const warnings = checkDraft(result.text, [
      ...facts,
      ...Object.values(request.context ?? {}),
      request.text,
      request.instruction,
    ]);
    return {
      ...result,
      ...(warnings.length ? { warnings } : {}),
      ...(detailsHidden ? { detailsHidden: true } : {}),
    };
  }

  /** Tóm tắt nhánh của một người: thành viên nào cũng xem được, dữ liệu lọc theo quyền xem. */
  async branchSummary(
    userId: string,
    treeId: string,
    request: AiBranchSummaryRequest,
  ): Promise<AiAssistResponse> {
    const { access, graph } = await this.treeData(userId, treeId);
    if (!access.inTree(request.personId)) throw notInTree();
    const facts = branchFacts(graph, request.personId);
    const prompt = this.prompt(() =>
      buildAssistPrompt(
        {
          field: "notes",
          action: request.instruction?.trim() ? "custom" : "draft",
          text: "",
          ...(request.instruction ? { instruction: request.instruction } : {}),
        },
        facts,
        BRANCH_SUMMARY_SPEC,
      ),
    );
    return this.generate(userId, prompt, `branch-summary (${facts.length} dữ kiện)`);
  }

  private prompt(build: () => AssistPrompt) {
    try {
      return build();
    } catch (error) {
      if (error instanceof AssistInputError)
        throw new BadRequestException({ code: "VALIDATION_ERROR", message: error.message });
      throw error;
    }
  }

  /** Trừ lượt, gọi model (thử lại, dự phòng), làm sạch kết quả; lỗi hay rỗng thì trả lại lượt. */
  private async generate(userId: string, prompt: AssistPrompt, label: string): Promise<AiAssistResponse> {
    const ai = this.chat.assistAi();
    const quota = await this.chat.reserveQuestion(userId);
    const started = Date.now();
    let raw: string;
    try {
      ({ result: raw } = await withModelFallback(
        (name) => generateText(ai.model, name, prompt),
        {
          model: ai.chatModel,
          fallbackModel: ai.fallbackChatModel,
          retry: WEB_RETRY,
          onRetry: (message) => this.logger.warn(message),
        },
      ));
    } catch (error) {
      await quota.refund();
      const kind = classifyGeminiError(error);
      this.logger.error(`${label} lỗi ${kind} sau ${Date.now() - started}ms: ${logError(error)}`);
      this.logger.error(`→ Cách xử lý: ${ADMIN_HINTS[kind]}`);
      throw new ServiceUnavailableException(describeChatError(error));
    }
    const text = cleanAssistOutput(raw, prompt.maxOutput);
    if (!text) {
      await quota.refund();
      throw new BadGatewayException({
        code: "AI_EMPTY",
        message: "AI chưa viết được nội dung. Bạn thử lại hoặc thêm vài thông tin nhé.",
      });
    }
    this.logger.log(`${label} ${Date.now() - started}ms ${text.length} ký tự`);
    return {
      text,
      remainingToday: quota.remainingToday,
      dailyQuestions: quota.dailyQuestions,
      resetsAt: quota.resetsAt,
    };
  }
}
