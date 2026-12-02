import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { AiExtractRequest, AiExtractResponse } from "@family-tree/shared-types";
import { TreeAccessService } from "../access/tree-access.service.js";
import { PrismaService } from "../database/prisma.service.js";
import type { ChatModel } from "./agent.js";
import { ChatService, describeChatError } from "./chat.service.js";
import {
  EXTRACT_SCHEMA,
  EXTRACT_SYSTEM_INSTRUCTION,
  ExtractInputError,
  decodeExtractFile,
  extractUserText,
  matchExisting,
  normalizeExtraction,
  parseModelJson,
} from "./extract.js";
import { FamilyGraph } from "./family-graph.js";
import {
  ADMIN_HINTS,
  classifyGeminiError,
  logError,
  withModelFallback,
  type RetryPolicy,
} from "./retry.js";
import { loadTreeSnapshot, viewerFromAccess } from "./tree-snapshot.js";

/** Mỗi model được chờ tối đa ngần này; quá thì coi như quá tải và chuyển model dự phòng. */
export const EXTRACT_TIMEOUT_MS = 75_000;
/**
 * Không thử lại cùng model: mỗi lần đọc tài liệu có thể mất cả phút và model đọc tài liệu chỉ có
 * vài chục lượt mỗi ngày. Lỗi tạm thời thì chuyển ngay sang model dự phòng.
 */
export const EXTRACT_RETRY: RetryPolicy = { attempts: 1, baseDelayMs: 1_000, maxRateLimitWaitMs: 0 };

/** Gửi file cho model, yêu cầu JSON theo schema, gom chữ trả về. Quá `timeoutMs` thì báo lỗi 504. */
export async function generateExtraction(
  model: ChatModel,
  modelName: string,
  file: { mimeType: string; data: string },
  userText: string,
  timeoutMs = EXTRACT_TIMEOUT_MS,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
  try {
    return await streamExtraction(model, modelName, file, userText, controller.signal);
  } catch (error) {
    if (controller.signal.aborted)
      // Lỗi tạm thời (như máy chủ quá tải) để withModelFallback chuyển sang model dự phòng.
      throw Object.assign(new Error(`${modelName} không trả lời trong ${timeoutMs / 1000} giây`), { status: 504 });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function streamExtraction(
  model: ChatModel,
  modelName: string,
  file: { mimeType: string; data: string },
  userText: string,
  signal: AbortSignal,
) {
  const stream = await model.generateContentStream({
    model: modelName,
    contents: [
      {
        role: "user",
        // File đặt trước chữ theo khuyến nghị của Gemini cho câu hỏi về một tài liệu.
        parts: [{ inlineData: { mimeType: file.mimeType, data: file.data } }, { text: userText }],
      },
    ],
    config: {
      systemInstruction: EXTRACT_SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseJsonSchema: EXTRACT_SCHEMA,
      abortSignal: signal,
    },
  });
  let text = "";
  for await (const chunk of stream) {
    signal.throwIfAborted();
    for (const part of chunk.candidates?.[0]?.content?.parts ?? [])
      if (part.text && !part.thought) text += part.text;
  }
  return text;
}

/**
 * Trích người và quan hệ từ ảnh, PDF gia phả (Task 21). Chỉ người thêm được thành viên (trưởng họ,
 * người quản lý nhánh) dùng được, vì kết quả để nhập vào cây. File không được lưu. Mỗi lần trừ một
 * lượt hỏi và một lượt ảnh trong ngày; model lỗi thì trả lại. Không ghi nội dung file vào log.
 */
@Injectable()
export class ExtractService {
  private readonly logger = new Logger(ExtractService.name);

  constructor(
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /** Quyền nhập người và ảnh chụp dòng họ (lọc theo quyền xem) để đối chiếu hồ sơ có sẵn. */
  protected async treeData(userId: string, treeId: string) {
    const access = await this.access.load(treeId, userId);
    // Tài liệu gia phả gửi sang AI: trưởng họ phải đã bật AI (LMS-023).
    await this.chat.requireAiEnabled(treeId);
    const viewer = viewerFromAccess(access);
    const snapshot = await loadTreeSnapshot(this.prisma, treeId, viewer);
    return {
      canImport: access.managesAnyBranch,
      graph: new FamilyGraph(snapshot, {
        treeId,
        userId,
        mePersonId: access.membership.personId,
        viewer,
      }),
    };
  }

  async extract(userId: string, treeId: string, request: AiExtractRequest): Promise<AiExtractResponse> {
    const { canImport, graph } = await this.treeData(userId, treeId);
    if (!canImport)
      throw new ForbiddenException({
        code: "EXTRACT_FORBIDDEN",
        message: "Chỉ trưởng họ hoặc người quản lý nhánh mới nhập được người từ ảnh, PDF.",
      });
    let file: ReturnType<typeof decodeExtractFile>;
    try {
      file = decodeExtractFile(request.file);
    } catch (error) {
      if (error instanceof ExtractInputError)
        throw new BadRequestException({ code: "INVALID_FILE", message: error.message });
      throw error;
    }
    const ai = this.chat.assistAi();
    const primary = ai.extractModel ?? ai.chatModel;
    const fallback = ai.extractModel ? ai.chatModel : ai.fallbackChatModel;
    const quota = await this.chat.reserveQuestion(userId, "image");
    const started = Date.now();
    const userText = extractUserText(request.hint, request.file.name);
    let raw: string;
    let model: string;
    try {
      ({ result: raw, model } = await withModelFallback(
        (name) => generateExtraction(ai.model, name, file, userText),
        {
          model: primary,
          fallbackModel: fallback,
          retry: EXTRACT_RETRY,
          onRetry: (message) => this.logger.warn(message),
        },
      ));
    } catch (error) {
      await quota.refund();
      const kind = classifyGeminiError(error);
      this.logger.error(
        `extract tree=${treeId} ${file.mimeType} ${file.bytes} byte lỗi ${kind} sau ${Date.now() - started}ms: ${logError(error)}`,
      );
      this.logger.error(`→ Cách xử lý: ${ADMIN_HINTS[kind]}`);
      throw new ServiceUnavailableException(describeChatError(error));
    }
    const parsed = parseModelJson(raw);
    if (parsed === null) {
      await quota.refund();
      this.logger.warn(`extract tree=${treeId} model ${model} trả JSON hỏng (${raw.length} ký tự)`);
      throw new BadGatewayException({
        code: "AI_EXTRACT_FAILED",
        message: "AI chưa đọc được tài liệu này. Bạn thử lại, hoặc chụp lại ảnh rõ hơn nhé.",
      });
    }
    const result = normalizeExtraction(parsed);
    this.logger.log(
      `extract tree=${treeId} ${file.mimeType} ${Math.round(file.bytes / 1024)} KB model ${model} ${Date.now() - started}ms: ${result.persons.length} người, ${result.relationships.length} quan hệ`,
    );
    return {
      ...result,
      persons: result.persons.map((person) => ({ ...person, matches: matchExisting(graph, person) })),
      model,
      remainingToday: quota.remainingToday,
    };
  }
}
