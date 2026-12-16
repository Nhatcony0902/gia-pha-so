import type { ChatModel } from "./agent.js";

export type RetryPolicy = {
  attempts: number;
  baseDelayMs: number;
  maxRateLimitWaitMs?: number;
};

export const WEB_RETRY: RetryPolicy = {
  attempts: 3,
  baseDelayMs: 1_000,
  maxRateLimitWaitMs: 20_000,
};
export const CLI_RETRY: RetryPolicy = {
  attempts: 4,
  baseDelayMs: 10_000,
  maxRateLimitWaitMs: 65_000,
};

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

export function isDailyQuotaError(error: unknown) {
  return statusOf(error) === 429 && /PerDay|per day/i.test(errorText(error));
}

export function isRateLimitError(error: unknown) {
  return statusOf(error) === 429 && !isDailyQuotaError(error);
}

export function suggestedRetryDelayMs(error: unknown): number | null {
  const text = errorText(error);
  const match =
    /"?retryDelay"?\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(text) ??
    /retry in (\d+(?:\.\d+)?)\s*(?:s|sec|seconds)\b/i.exec(text);
  if (!match) return null;
  const ms = Math.ceil(Number(match[1]) * 1000);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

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
  if (status === 400) return "bad_request";
  if (status === undefined && NETWORK_ERROR.test(text)) return "network";
  return "unknown";
}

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

export function logError(error: unknown) {
  const status = statusOf(error);
  return `${status !== undefined ? `HTTP ${status} ` : ""}${errorText(error).trim().replace(/\s+/g, " ").slice(0, 300)}`;
}

export function isTransientError(error: unknown) {
  if (isAbortError(error)) return false;
  const status = statusOf(error);
  if (status !== undefined) return RETRYABLE_STATUS.has(status);
  return NETWORK_ERROR.test(errorText(error));
}

export function retryDelay(policy: RetryPolicy, attempt: number) {
  return policy.baseDelayMs * 2 ** (attempt - 1);
}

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
  return errorText(error).trim().slice(0, 80);
}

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
  return () => {
    const turn = queue.then(wait);
    queue = turn.catch(() => {});
    return turn;
  };
}

export function pacedModel(model: ChatModel, perMinute: number): ChatModel {
  const pace = createPacer(perMinute);
  return {
    async generateContentStream(params) {
      await pace();
      return model.generateContentStream(params);
    },
  };
}

export async function withModelFallback<T>(
  run: (model: string) => Promise<T>,
  options: {
    model: string;
    fallbackModel?: string;
    retry: RetryPolicy;
    signal?: AbortSignal;
    onRetry?: (message: string) => void;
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
