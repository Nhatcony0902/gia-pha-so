import { FACE_DIMENSIONS } from "./face-store.js";
import type { FaceBox } from "./face-matching.js";

/** Một khuôn mặt face-service trả về: khung theo tỉ lệ 0..1, điểm phát hiện, embedding đã chuẩn hóa. */
export type DetectedFace = { bbox: FaceBox; score: number; embedding: number[] };

export type DetectResult = {
  model: string;
  /** Kích thước ảnh (đã xoay theo EXIF), theo pixel. */
  width: number;
  height: number;
  /** Trái sang phải. */
  faces: DetectedFace[];
};

/** Phát hiện mặt trong bytes của một ảnh. Thay bằng bản giả trong test. */
export interface FaceDetector {
  detect(image: Buffer, signal?: AbortSignal): Promise<DetectResult>;
}

export class FaceServiceError extends Error {
  constructor(
    message: string,
    /** Lỗi do ảnh (không đọc được, quá lớn): thử lại không có ích. */
    readonly permanent = false,
  ) {
    super(message);
  }
}

const isUnit = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

function parseFace(value: unknown): DetectedFace {
  const face = value as { bbox?: Record<string, unknown>; score?: unknown; embedding?: unknown };
  const box = face?.bbox;
  if (!box || !isUnit(box.x) || !isUnit(box.y) || !isUnit(box.w) || !isUnit(box.h))
    throw new FaceServiceError("face-service trả khung mặt không hợp lệ");
  if (!isUnit(face.score)) throw new FaceServiceError("face-service trả điểm không hợp lệ");
  const embedding = face.embedding;
  if (
    !Array.isArray(embedding) ||
    embedding.length !== FACE_DIMENSIONS ||
    !embedding.every((v) => typeof v === "number" && Number.isFinite(v))
  )
    throw new FaceServiceError("face-service trả embedding không hợp lệ");
  return {
    bbox: { x: box.x, y: box.y, w: box.w, h: box.h },
    score: face.score,
    embedding: embedding as number[],
  };
}

/** Kiểm tra dữ liệu face-service trả về trước khi ghi vào DB. */
export function parseDetectResult(value: unknown): DetectResult {
  const body = value as Record<string, unknown>;
  if (
    !body ||
    typeof body.model !== "string" ||
    !body.model ||
    !Number.isInteger(body.width) ||
    !Number.isInteger(body.height) ||
    (body.width as number) <= 0 ||
    (body.height as number) <= 0 ||
    !Array.isArray(body.faces)
  )
    throw new FaceServiceError("face-service trả dữ liệu không hợp lệ");
  return {
    model: body.model,
    width: body.width as number,
    height: body.height as number,
    faces: body.faces.map(parseFace),
  };
}

/** Gọi face-service qua HTTP (`FACE_SERVICE_URL`). */
export class HttpFaceDetector implements FaceDetector {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 60_000,
  ) {}

  async detect(image: Buffer, signal?: AbortSignal): Promise<DetectResult> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    let response: Response;
    try {
      response = await fetch(new URL("/detect", this.baseUrl), {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: new Uint8Array(image),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      throw new FaceServiceError(
        `Không gọi được face-service: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (response.status === 400 || response.status === 413) {
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      throw new FaceServiceError(body?.message ?? `face-service từ chối ảnh (${response.status})`, true);
    }
    if (!response.ok) throw new FaceServiceError(`face-service lỗi ${response.status}`);
    return parseDetectResult(await response.json());
  }
}

/** Chưa đặt FACE_SERVICE_URL thì tắt nhận diện. */
export function faceServiceUrl(env: NodeJS.ProcessEnv = process.env) {
  const value = env.FACE_SERVICE_URL?.trim();
  return value ? value : null;
}
