import type { ChatModel } from "./agent.js";

/**
 * Xử lý lỗi tạm thời khi gọi Gemini (LMS-016). Free tier hay trả 503 "high demand", 429 và
 * thỉnh thoảng rớt kết nối ("fetch failed"): những lỗi này thử lại hoặc đổi model dự phòng là qua.
 */

export type RetryPolicy = {
  /** Số lần gọi tối đa với mỗi model (tính cả lần đầu). */
  attempts: number;
  /** Thời gian chờ trước lần thử lại thứ nhất; các lần sau gấp đôi. */
  baseDelayMs: number;
  /**
   * Chờ tối đa bao lâu khi Gemini báo vượt hạn mức phút kèm thời gian nên chờ (retryDelay).
   * Gemini bảo chờ lâu hơn thế thì không chờ nữa mà báo lỗi.
   */
  maxRateLimitWaitMs?: number;
  /**
   * Chờ tối đa bấy nhiêu ms cho mỗi chunk (kể cả chunk đầu). Gemini đôi khi giữ kết nối mà không
   * trả gì (hay gặp ngay sau 503); quá hạn thì coi như lỗi tạm thời để thử lại / đổi model.
   * Bỏ trống thì không giới hạn.
   */
  timeoutMs?: number;
};

/** Web: người dùng đang chờ, chỉ chờ ngắn (1s, 2s) rồi chuyển model dự phòng. */
export const WEB_RETRY: RetryPolicy = {
  attempts: 3,
  baseDelayMs: 1_000,
  maxRateLimitWaitMs: 20_000,
  timeoutMs: 30_000,
};
/** CLI (ai:chat, ai:eval): không ai chờ, chờ lâu hơn để qua đợt quá tải (10s, 20s, 40s). */
export const CLI_RETRY: RetryPolicy = {
  attempts: 4,
  baseDelayMs: 10_000,
  maxRateLimitWaitMs: 65_000,
  timeoutMs: 90_000,
};

/** Gemini không trả dữ liệu trong thời hạn `timeoutMs` (LMS-016). */
export class GeminiTimeoutError extends Error {
  override name = "GeminiTimeoutError";
  constructor(ms: number) {
    super(`Gemini không phản hồi sau ${ms / 1000}s`);
  }
}

/**
 * Chờ `promise` tối đa `ms`. Quá hạn thì gọi `onTimeout` (để hủy request) và ném
 * GeminiTimeoutError; người dùng hủy (`signal`) thì ném lý do hủy ngay.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number | undefined,
  signal?: AbortSignal,
  onTimeout?: () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(signal!.reason);
    };
    const timer =
      ms === undefined
        ? undefined
        : setTimeout(() => {
            cleanup();
            onTimeout?.();
            reject(new GeminiTimeoutError(ms));
          }, ms);
    // Gắn handler trước: kể cả khi đã hủy, promise bị bỏ dở vẫn có người bắt lỗi (không
    // thành unhandledRejection khi request bị hủy theo).
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Gọi `generateContentStream` và đọc hết stream, mỗi bước (mở kết nối, từng chunk) chờ tối đa
 * `timeoutMs`. Mỗi lần gọi có AbortController riêng: quá hạn thì chỉ hủy lần gọi này (đóng kết
 * nối), người dùng hủy (`signal`) thì hủy theo ngay.
 */
export async function streamWithTimeout<Chunk>(
  open: (abortSignal: AbortSignal) => Promise<AsyncIterable<Chunk>>,
  onChunk: (chunk: Chunk) => void,
  timeoutMs: number | undefined,
  signal?: AbortSignal,
) {
  const attempt = new AbortController();
  const onUserAbort = () => attempt.abort(signal!.reason);
  signal?.addEventListener("abort", onUserAbort, { once: true });
  const step = <T>(promise: Promise<T>) =>
    withTimeout(promise, timeoutMs, signal, () => attempt.abort());
  let iterator: AsyncIterator<Chunk> | undefined;
  try {
    const stream = await step(open(attempt.signal));
    iterator = stream[Symbol.asyncIterator]();
    for (;;) {
      const next = await step(iterator.next());
      if (next.done) break;
      onChunk(next.value);
    }
  } catch (error) {
    // Lần gọi bị bỏ dở (quá hạn, đứt mạng): đóng stream, không chờ vì nó có thể đang treo.
    void iterator?.return?.()?.catch(() => {});
    throw error;
  } finally {
    signal?.removeEventListener("abort", onUserAbort);
  }
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const NETWORK_ERROR =
  /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|UND_ERR_|network/i;

function statusOf(error: unknown) {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

function errorText(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  const cause = (error as { cause?: unknown }).cause;
  const causeText =
    cause instanceof Error
      ? `${cause.message} ${(cause as { code?: string }).code ?? ""}`
      : "";
  return `${error.message} ${causeText}`;
}

export function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

/** Lỗi 429 vì hết số request trong ngày (free tier): thử lại trong vài phút cũng vô ích. */
export function isDailyQuotaError(error: unknown) {
  return statusOf(error) === 429 && /PerDay|per day/i.test(errorText(error));
}

/**
 * Lỗi 429 vì vượt hạn mức theo phút (request/phút, token/phút). Hạn mức tính theo cửa sổ một
 * phút, nên thử lại sau 1–2 giây gần như chắc chắn lại bị từ chối mà vẫn tốn lượt.
 */
export function isRateLimitError(error: unknown) {
  return statusOf(error) === 429 && !isDailyQuotaError(error);
}

/**
 * Thời gian Gemini gợi ý chờ trước khi thử lại, đọc từ RetryInfo (`"retryDelay": "23s"`) hoặc câu
 * "Please retry in 23.5s". Không có thì null.
 */
export function suggestedRetryDelayMs(error: unknown): number | null {
  const text = errorText(error);
  const match =
    /"?retryDelay"?\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(text) ??
    /retry in (\d+(?:\.\d+)?)\s*(?:s|sec|seconds)\b/i.exec(text);
  if (!match) return null;
  const ms = Math.ceil(Number(match[1]) * 1000);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/**
 * Model không gọi được với key này (sai tên model, model đã ngừng, key không có quyền với model):
 * thử lại vô ích, nhưng model dự phòng có thể vẫn chạy.
 */
export function isModelUnavailableError(error: unknown) {
  const status = statusOf(error);
  if (status === 404) return true;
  return (
    status === 400 &&
    /model.*(not found|not supported|is not available|unknown)|unknown model|invalid model/i.test(
      errorText(error),
    )
  );
}

export type GeminiErrorKind =
  | "auth"
  | "model_unavailable"
  | "daily_quota"
  | "rate_limited"
  | "overloaded"
  | "network"
  | "region"
  | "bad_request"
  | "unknown";

/** Phân loại lỗi Gemini để báo người dùng đúng lý do và ghi log hướng dẫn cho người quản trị. */
export function classifyGeminiError(error: unknown): GeminiErrorKind {
  const status = statusOf(error);
  const text = errorText(error);
  if (/location is not supported|FAILED_PRECONDITION.*(region|location)/i.test(text))
    return "region";
  if (isModelUnavailableError(error)) return "model_unavailable";
  if (
    status === 401 ||
    status === 403 ||
    /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(text)
  )
    return "auth";
  if (isDailyQuotaError(error)) return "daily_quota";
  if (status === 429) return "rate_limited";
  if (status !== undefined && status >= 500) return "overloaded";
  // Treo không trả gì quá hạn, thường đi kèm đợt quá tải (LMS-016).
  if (error instanceof GeminiTimeoutError) return "overloaded";
  if (status === 400) return "bad_request";
  if (status === undefined && NETWORK_ERROR.test(text)) return "network";
  return "unknown";
}

/** Việc người quản trị cần làm với từng loại lỗi. Chỉ ghi vào log máy chủ, không gửi cho người dùng. */
export const ADMIN_HINTS: Record<GeminiErrorKind, string> = {
  auth: "GEMINI_API_KEY sai, bị thu hồi hoặc không có quyền. Tạo key mới ở https://aistudio.google.com/apikey, đặt vào src/backend/.env rồi khởi động lại API.",
  model_unavailable:
    "Model không gọi được với key này. Chạy `npm run ai:models` để xem mã model hợp lệ rồi sửa GEMINI_CHAT_MODEL / GEMINI_CHAT_FALLBACK_MODEL.",
  daily_quota:
    "Hết hạn mức request trong ngày của model (free tier). Đặt GEMINI_CHAT_FALLBACK_MODEL sang model khác, chờ sang ngày (giờ Thái Bình Dương), hoặc bật thanh toán trong AI Studio.",
  rate_limited:
    "Vượt hạn mức request/phút hoặc token/phút. Giảm số người hỏi cùng lúc hoặc chờ một phút; xem Rate limits trong AI Studio.",
  overloaded:
    "Máy chủ Gemini quá tải hoặc lỗi tạm thời. Thường tự hết sau vài phút; nên đặt GEMINI_CHAT_FALLBACK_MODEL.",
  network:
    "Máy chủ API không kết nối được tới generativelanguage.googleapis.com. Kiểm tra mạng, tường lửa hoặc proxy (GEMINI_BASE_URL).",
  region:
    "Gemini API không hỗ trợ khu vực mà máy chủ đang gọi từ đó. Cần chạy máy chủ ở khu vực được hỗ trợ hoặc qua proxy.",
  bad_request:
    "Gemini từ chối yêu cầu (400). Xem thông điệp lỗi trong log; có thể do lịch sử hội thoại hoặc dữ liệu ảnh không hợp lệ.",
  unknown: "Lỗi không rõ. Xem thông điệp lỗi đầy đủ trong log.",
};

/** Mô tả lỗi một dòng cho log, đã cắt ngắn. Không chứa nội dung câu hỏi. */
export function logError(error: unknown) {
  const status = statusOf(error);
  return `${status !== undefined ? `HTTP ${status} ` : ""}${errorText(error).trim().replace(/\s+/g, " ").slice(0, 300)}`;
}

/** Lỗi tạm thời: quá tải, lỗi server, rớt mạng. Lỗi 400/401/403/404 là lỗi thật, không thử lại. */
export function isTransientError(error: unknown) {
  if (isAbortError(error)) return false;
  if (error instanceof GeminiTimeoutError) return true;
  const status = statusOf(error);
  if (status !== undefined) return RETRYABLE_STATUS.has(status);
  return NETWORK_ERROR.test(errorText(error));
}

export function retryDelay(policy: RetryPolicy, attempt: number) {
  return policy.baseDelayMs * 2 ** (attempt - 1);
}

/** Chờ `ms`, dừng ngay (ném AbortError) nếu người dùng hủy. */
export function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function shortError(error: unknown) {
  const status = statusOf(error);
  if (status !== undefined) return `HTTP ${status}`;
  if (error instanceof GeminiTimeoutError) return error.message;
  return errorText(error).trim().slice(0, 80);
}

/**
 * Giãn nhịp: trong mọi cửa sổ 60 giây chỉ cho `perMinute` lần gọi bắt đầu, lần vượt phải chờ.
 * Dùng cho CLI (ai:eval chạy liên tục) để không chạm hạn mức request/phút của free tier.
 */
export function createPacer(
  perMinute: number,
  clock: { now(): number; sleep(ms: number): Promise<void> } = {
    now: () => Date.now(),
    sleep: (ms) => sleep(ms),
  },
) {
  const started: number[] = [];
  let queue = Promise.resolve();
  const wait = async () => {
    for (;;) {
      const now = clock.now();
      while (started.length && now - started[0]! >= 60_000) started.shift();
      if (started.length < perMinute) {
        started.push(now);
        return;
      }
      await clock.sleep(started[0]! + 60_000 - now);
    }
  };
  /** Chờ tới lượt. Các lần gọi đồng thời xếp hàng theo thứ tự. */
  return () => {
    const turn = queue.then(wait);
    queue = turn.catch(() => {});
    return turn;
  };
}

/** Bọc model chat để mỗi lần gọi chờ tới lượt theo `createPacer`. */
export function pacedModel(model: ChatModel, perMinute: number): ChatModel {
  const pace = createPacer(perMinute);
  return {
    async generateContentStream(params) {
      await pace();
      return model.generateContentStream(params);
    },
  };
}

/**
 * Gọi model với thử lại và model dự phòng. Lỗi tạm thời thì thử lại (chờ 1s, 2s…); hết lượt thử,
 * model không gọi được, hết hạn mức ngày, hoặc vượt hạn mức phút khi có dự phòng thì chuyển sang
 * model dự phòng và thử lại từ đầu. Không có dự phòng mà vượt hạn mức phút thì chờ đúng thời gian
 * Gemini gợi ý (quá `maxRateLimitWaitMs` thì báo lỗi ngay). Trả về cả model đã dùng, để lượt sau
 * dùng tiếp model đó.
 */
export async function withModelFallback<T>(
  run: (model: string) => Promise<T>,
  options: {
    model: string;
    fallbackModel?: string;
    retry: RetryPolicy;
    signal?: AbortSignal;
    onRetry?: (message: string) => void;
    /** Vừa chuyển sang model dự phòng (agent thay thought signature của model cũ). */
    onSwitch?: (model: string) => void;
  },
): Promise<{ result: T; model: string; retries: number }> {
  const { retry, signal } = options;
  const fallback =
    options.fallbackModel && options.fallbackModel !== options.model
      ? options.fallbackModel
      : undefined;
  let model = options.model;
  let retries = 0;
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return { result: await run(model), model, retries };
    } catch (error) {
      if (signal?.aborted) throw error;
      const unavailable = isModelUnavailableError(error);
      if (!unavailable && !isTransientError(error)) throw error;
      const canSwitch = fallback !== undefined && model !== fallback;
      const rateLimited = isRateLimitError(error);
      const exhausted =
        unavailable ||
        attempt >= retry.attempts ||
        isDailyQuotaError(error) ||
        (rateLimited && canSwitch);
      if (exhausted) {
        if (!canSwitch) throw error;
        options.onRetry?.(`${model} lỗi (${shortError(error)}), chuyển sang ${fallback}`);
        model = fallback;
        options.onSwitch?.(model);
        attempt = 0;
        retries++;
        continue;
      }
      let waitMs = retryDelay(retry, attempt);
      if (rateLimited) {
        waitMs = Math.max(waitMs, suggestedRetryDelayMs(error) ?? 0);
        // Phải chờ quá lâu thì báo lỗi ngay, không để người dùng chờ vô ích.
        if (retry.maxRateLimitWaitMs !== undefined && waitMs > retry.maxRateLimitWaitMs)
          throw error;
      }
      options.onRetry?.(
        `${model} lỗi (${shortError(error)}), thử lại sau ${waitMs / 1000}s (lần ${attempt + 1}/${retry.attempts})`,
      );
      retries++;
      await sleep(waitMs, signal);
    }
  }
}

/** Thử lại `run` khi gặp lỗi tạm thời (dùng cho embedding ở CLI). */
export async function withRetry<T>(
  run: () => Promise<T>,
  policy: RetryPolicy = CLI_RETRY,
  onRetry: (message: string) => void = (message) => console.warn(message),
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (
        attempt >= policy.attempts ||
        !isTransientError(error) ||
        isDailyQuotaError(error)
      )
        throw error;
      const waitMs = retryDelay(policy, attempt);
      onRetry(
        `  Gemini lỗi (${shortError(error)}), thử lại sau ${waitMs / 1000}s…`,
      );
      await sleep(waitMs);
    }
  }
}
