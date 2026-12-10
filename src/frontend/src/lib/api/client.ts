import type {
  ApiErrorResponse,
  AuthResponse,
  RuleViolationView,
} from "@family-tree/shared-types";

const apiUrl = import.meta.env.VITE_API_URL ?? "/api";
let accessToken: string | null = null;
let refreshPromise: Promise<AuthResponse> | null = null;
/** Nhận mã lỗi của lần làm mới phiên thất bại, ví dụ ACCOUNT_SUSPENDED khi tài khoản bị khóa. */
let sessionExpiredHandler: ((code?: string) => void) | null = null;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Vi phạm quy tắc gia phả (mã RULE_VIOLATION hoặc RULE_WARNINGS). */
    public readonly violations: RuleViolationView[] = [],
  ) {
    super(message);
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}
export function setSessionExpiredHandler(
  handler: ((code?: string) => void) | null,
) {
  sessionExpiredHandler = handler;
}

async function parse<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as
    T | ApiErrorResponse | null;
  if (!response.ok) {
    const error = (body as ApiErrorResponse | null)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? `HTTP_${response.status}`,
      error?.message ?? "Không thể kết nối máy chủ",
      error?.violations ?? [],
    );
  }
  return body as T;
}

export async function publicApi<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  return parse<T>(
    await fetch(`${apiUrl}${path}`, {
      ...init,
      headers,
      credentials: "include",
    }),
  );
}

export async function refreshAccessToken(): Promise<AuthResponse> {
  refreshPromise ??= publicApi<AuthResponse>("/auth/refresh", {
    method: "POST",
  })
    .then((result) => {
      setAccessToken(result.accessToken);
      return result;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

/**
 * fetch kèm access token, tự làm mới token một lần khi gặp 401. Trả nguyên Response để
 * đọc được cả luồng (SSE của chatbot). Dùng `apiRequest` cho API JSON thông thường.
 */
export async function authorizedFetch(
  path: string,
  init: RequestInit = {},
  canRetry = true,
): Promise<Response> {
  const headers = new Headers(init.headers);
  // FormData tự đặt multipart kèm boundary, không được ghi đè.
  if (init.body && !(init.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const hadSession = Boolean(accessToken);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });
  if (response.status === 401 && canRetry && !path.startsWith("/auth/")) {
    try {
      await refreshAccessToken();
      return authorizedFetch(path, init, false);
    } catch (error) {
      setAccessToken(null);
      // Khách chưa đăng nhập (xem gia phả công khai) không có phiên nào để báo hết hạn.
      if (hadSession)
        sessionExpiredHandler?.(error instanceof ApiError ? error.code : undefined);
    }
  }
  return response;
}

/** Quản trị viên đang tạm khóa gia phả (403 TREE_SUSPENDED). */
export const isTreeSuspended = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.code === "TREE_SUSPENDED";

/** Đọc lỗi API (JSON `{ error }`) thành ApiError. */
export async function errorFromResponse(response: Response) {
  const body = (await response
    .json()
    .catch(() => null)) as ApiErrorResponse | null;
  return new ApiError(
    response.status,
    body?.error?.code ?? `HTTP_${response.status}`,
    body?.error?.message ?? "Không thể kết nối máy chủ",
    body?.error?.violations ?? [],
  );
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  return parse<T>(await authorizedFetch(path, init));
}

export function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>(path);
}
export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
export function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: "PATCH", body: JSON.stringify(body) });
}
export function apiDelete<T>(path: string): Promise<T> {
  return apiRequest<T>(path, { method: "DELETE" });
}
/** Gửi multipart (tải tệp lên máy chủ). */
export function apiUpload<T>(path: string, body: FormData): Promise<T> {
  return apiRequest<T>(path, { method: "POST", body });
}
