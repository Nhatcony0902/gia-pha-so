import { GoogleGenAI } from "@google/genai";
import type { Embedder } from "./content-search.js";

/**
 * Model chat mặc định khi không đặt GEMINI_CHAT_MODEL. Bản Lite có hạn mức free tier cao nhất
 * (500 request/ngày so với 20 của bản Flash), mà mỗi câu hỏi tốn 2–4 request.
 */
export const DEFAULT_CHAT_MODEL = "gemini-3.5-flash-lite";

/** Cấu hình Gemini lấy từ biến môi trường (ADR-0005). Đổi model không cần sửa code. */
export function geminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey)
    throw new Error(
      "Thiếu GEMINI_API_KEY trong src/backend/.env (lấy key ở https://aistudio.google.com/apikey)",
    );
  return {
    apiKey,
    chatModel: process.env.GEMINI_CHAT_MODEL || DEFAULT_CHAT_MODEL,
    /** Model dự phòng khi model chính quá tải (503) hoặc hết quota. Để trống thì không đổi model. */
    fallbackChatModel: process.env.GEMINI_CHAT_FALLBACK_MODEL || undefined,
    /** Model đọc ảnh / PDF gia phả (nhập từ ảnh). Để trống thì dùng model chat. */
    extractModel: process.env.GEMINI_EXTRACT_MODEL || undefined,
    embeddingModel:
      process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001",
    embeddingDimensions: Number(process.env.GEMINI_EMBEDDING_DIMENSIONS ?? 768),
    /** Tùy chọn: gọi qua proxy hoặc server giả khi kiểm thử end-to-end. */
    baseUrl: process.env.GEMINI_BASE_URL || undefined,
  };
}

export function createGemini() {
  const config = geminiConfig();
  const client = new GoogleGenAI({
    apiKey: config.apiKey,
    ...(config.baseUrl ? { httpOptions: { baseUrl: config.baseUrl } } : {}),
  });
  const embedder: Embedder = {
    async embed(texts, kind) {
      const vectors: number[][] = [];
      for (let i = 0; i < texts.length; i += 100) {
        const response = await client.models.embedContent({
          model: config.embeddingModel,
          contents: texts.slice(i, i + 100),
          config: {
            taskType:
              kind === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT",
            outputDimensionality: config.embeddingDimensions,
          },
        });
        for (const embedding of response.embeddings ?? [])
          vectors.push(embedding.values ?? []);
      }
      return vectors;
    },
  };
  return { config, model: client.models, embedder };
}
