/**
 * Đánh giá bản nháp tiểu sử AI (LMS-015) trên các hồ sơ mẫu của dòng họ Lê Đình, ghi báo cáo vào
 * docs/ai/eval-results/. Tự động đếm năm/tên không có trong dữ kiện (checkDraft); số câu bịa và
 * điểm văn phong 1–5 do người đọc điền vào báo cáo.
 *   npm run ai:biography-eval -w @family-tree/api
 * Cần đã seed (npm run db:seed) và gia phả Lê Đình đã bật AI.
 */
import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import type { BiographyStyle } from "@family-tree/shared-types";
import { snapshotForAi } from "../ai-privacy.js";
import {
  biographyFacts,
  checkDraft,
  generateBiographyText,
} from "../biography.js";
import { FamilyGraph } from "../family-graph.js";
import { createGemini } from "../gemini.js";
import { CLI_RETRY, isDailyQuotaError } from "../retry.js";
import { loadTreeSnapshot } from "../tree-snapshot.js";

const TREE = "seed-tree-le-dinh-an-phu";

/** Hồ sơ mẫu: người đã mất nhiều dữ kiện, người mất trẻ, con nuôi, người còn sống (chia sẻ và bị ẩn). */
const CASES: Array<{
  key: string;
  style: BiographyStyle;
  hideLiving?: boolean;
  why: string;
}> = [
  {
    key: "khang",
    style: "PHA_KY",
    why: "Cụ tổ, có tên gọi khác, hai vợ, 5 con",
  },
  { key: "khang", style: "STORY", why: "Cùng người, kiểu tiểu sử" },
  {
    key: "lua",
    style: "PHA_KY",
    why: "Vợ cả, ít dữ kiện, ngày sinh chỉ có năm",
  },
  { key: "hien", style: "STORY", why: "Vợ kế, có tiểu sử sẵn" },
  { key: "phuc", style: "PHA_KY", why: "Con trưởng, giữ việc họ" },
  { key: "mai", style: "STORY", why: "Con gái lấy chồng họ khác" },
  { key: "loc", style: "STORY", why: "Hai lần kết hôn, có con nuôi" },
  { key: "dung", style: "PHA_KY", why: "Liệt sĩ mất trẻ, không vợ con" },
  { key: "kien", style: "STORY", why: "Con rể đã mất" },
  { key: "tho", style: "STORY", why: "Còn sống, gia phả chia sẻ chi tiết" },
  { key: "an", style: "PHA_KY", why: "Con nuôi, còn sống" },
  {
    key: "hung",
    style: "STORY",
    hideLiving: true,
    why: "Còn sống, gia phả ẩn chi tiết (ADR-0008)",
  },
  {
    key: "huong",
    style: "PHA_KY",
    hideLiving: true,
    why: "Còn sống, bị ẩn, có tiểu sử sẵn",
  },
];

const prisma = new PrismaClient();
const gemini = createGemini();
const snapshot = await loadTreeSnapshot(prisma, TREE);
const context = { treeId: TREE, userId: "eval", mePersonId: null };
const shared = new FamilyGraph(snapshot, context);
const hidden = new FamilyGraph(
  snapshotForAi(snapshot, { aiShareLivingDetails: false }, null),
  context,
);

type Row = {
  name: string;
  style: BiographyStyle;
  hideLiving: boolean;
  why: string;
  text?: string;
  error?: string;
  warnings: string[];
  model?: string;
  seconds: number;
};
const rows: Row[] = [];
let quotaExhausted = false;

try {
  for (const item of CASES) {
    const graph = item.hideLiving ? hidden : shared;
    const personId = `seed-le-${item.key}`;
    const facts = biographyFacts(graph, personId);
    const row: Row = {
      name: graph.person(personId).fullName,
      style: item.style,
      hideLiving: Boolean(item.hideLiving),
      why: item.why,
      warnings: [],
      seconds: 0,
    };
    rows.push(row);
    if (quotaExhausted) {
      row.error = "bỏ qua: hết quota Gemini trong ngày";
      continue;
    }
    process.stdout.write(`${row.name} (${item.style})… `);
    const started = Date.now();
    try {
      const result = await generateBiographyText({
        model: gemini.model,
        modelName: gemini.config.chatModel,
        fallbackModelName: gemini.config.fallbackChatModel,
        style: item.style,
        facts,
        retry: CLI_RETRY,
        onRetry: (message) => console.warn(`\n  ↻ ${message}`),
      });
      row.text = result.text;
      row.model = result.model;
      row.warnings = checkDraft(result.text, facts).map(
        (w) => `${w.kind === "YEAR" ? "năm" : "tên"} ${w.text}`,
      );
    } catch (error) {
      row.error = error instanceof Error ? error.message : String(error);
      if (isDailyQuotaError(error)) quotaExhausted = true;
    }
    row.seconds = Math.round((Date.now() - started) / 100) / 10;
    console.log(row.error ? `lỗi: ${row.error}` : `${row.seconds}s`);
  }
} finally {
  await prisma.$disconnect();
}

const styleLabel = (style: BiographyStyle) =>
  style === "PHA_KY" ? "Phả ký" : "Tiểu sử";
const now = new Date();
const done = rows.filter((row) => row.text);
const report = `# Đánh giá AI viết tiểu sử (LMS-015) – ${now.toISOString().slice(0, 16).replace("T", " ")} UTC

- Model: \`${gemini.config.chatModel}\`${gemini.config.fallbackChatModel ? `, dự phòng \`${gemini.config.fallbackChatModel}\`` : ""}
- Dòng họ mẫu Lê Đình (\`${TREE}\`), ${rows.length} bản nháp trên ${new Set(CASES.map((c) => c.key)).size} hồ sơ, viết được ${done.length}.
- Cột "Cảnh báo tự động": năm hoặc tên riêng trong bản nháp không có trong dữ kiện gửi cho AI (\`checkDraft\`).
- Cột "Câu bịa" và "Văn phong (1–5)": người đọc điền sau khi so bản nháp với hồ sơ.

| # | Người | Kiểu | Chế độ | Lý do chọn | Thời gian | Cảnh báo tự động | Câu bịa | Văn phong (1–5) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows
  .map(
    (row, i) =>
      `| ${i + 1} | ${row.name} | ${styleLabel(row.style)} | ${row.hideLiving ? "ẩn người còn sống" : "chia sẻ"} | ${row.why} | ${row.error ? "lỗi" : `${row.seconds}s${row.model && row.model !== gemini.config.chatModel ? ` (${row.model})` : ""}`} | ${row.warnings.join(", ") || (row.error ? "–" : "0")} |  |  |`,
  )
  .join("\n")}

## Bản nháp

${rows
  .map(
    (row, i) =>
      `### ${i + 1}. ${row.name} – ${styleLabel(row.style)}${row.hideLiving ? " (ẩn chi tiết người còn sống)" : ""}\n\n${
        row.error
          ? `> Lỗi: ${row.error}`
          : row
              .text!.split("\n")
              .map((line) => `> ${line}`)
              .join("\n")
      }\n`,
  )
  .join("\n")}`;

const dir = new URL("../../../../../../docs/ai/eval-results/", import.meta.url);
await mkdir(dir, { recursive: true });
const file = new URL(
  `${now.toISOString().slice(0, 10)}-biography-${gemini.config.chatModel.replace(/[^a-z0-9.-]/gi, "_")}.md`,
  dir,
);
await writeFile(file, report);
console.log(`\nĐã ghi ${file.pathname}`);
