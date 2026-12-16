import { GoogleGenAI } from "@google/genai";
import type { Embedder } from "./content-search.js";

export const DEFAULT_CHAT_MODEL = "gemini-3.5-flash-lite";

export function geminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey)
    throw new Error(
      "Thiếu GEMINI_API_KEY trong src/backend/.env (lấy key ở https://aistudio.google.com/apikey)",
    );
  return {
    apiKey,
    chatModel: process.env.GEMINI_CHAT_MODEL || DEFAULT_CHAT_MODEL,
    fallbackChatModel: process.env.GEMINI_CHAT_FALLBACK_MODEL || undefined,
    extractModel: process.env.GEMINI_EXTRACT_MODEL || undefined,
    embeddingModel:
      process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001",
    embeddingDimensions: Number(process.env.GEMINI_EMBEDDING_DIMENSIONS ?? 768),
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
