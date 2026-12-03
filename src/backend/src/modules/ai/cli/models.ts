import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import { geminiConfig } from "../gemini.js";

/**
 * `npm run ai:models`: liệt kê các model Gemini mà GEMINI_API_KEY gọi được, kèm mã API để đặt vào
 * GEMINI_CHAT_MODEL / GEMINI_CHAT_FALLBACK_MODEL / GEMINI_EXTRACT_MODEL. Không in key ra màn hình.
 * Hạn mức (RPM, RPD) không có trong API này: xem ở trang Rate limits của Google AI Studio.
 */
async function main() {
  const config = geminiConfig();
  const client = new GoogleGenAI({
    apiKey: config.apiKey,
    ...(config.baseUrl ? { httpOptions: { baseUrl: config.baseUrl } } : {}),
  });
  const filter = process.argv[2]?.toLowerCase();
  const rows: Array<{ id: string; name: string; actions: string }> = [];
  for await (const model of await client.models.list({
    config: { pageSize: 100 },
  })) {
    const id = (model.name ?? "").replace(/^models\//, "");
    const name = model.displayName ?? "";
    if (filter && !`${id} ${name}`.toLowerCase().includes(filter)) continue;
    rows.push({ id, name, actions: (model.supportedActions ?? []).join(",") });
  }
  rows.sort((a, b) => a.id.localeCompare(b.id));
  for (const row of rows)
    console.log(`${row.id.padEnd(42)} ${row.name.padEnd(36)} ${row.actions}`);
  console.log(`\n${rows.length} model. Đang dùng: chat=${config.chatModel}, dự phòng=${config.fallbackChatModel ?? "-"}, đọc ảnh/PDF=${config.extractModel ?? config.chatModel}`);
}

main().catch((error: unknown) => {
  const status = (error as { status?: number }).status;
  console.error(
    `Không liệt kê được model${status ? ` (HTTP ${status})` : ""}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
