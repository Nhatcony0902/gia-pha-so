/**
 * Hỏi thử chatbot từ terminal (prototype LMS-016).
 *   npx tsx src/modules/ai/cli/chat.ts "Ông nội tôi là ai?"          (trong src/backend)
 *   npx tsx src/modules/ai/cli/chat.ts --as nam@example.com
 * Không truyền câu hỏi thì vào chế độ hỏi liên tục. --tree <id> khi tài khoản thuộc nhiều gia phả,
 * --no-search để tắt search_content (phương án dự phòng của ADR-0004), --memory để giữ vector
 * trong bộ nhớ thay vì pgvector. --image <file> gửi kèm ảnh JPEG/PNG/WebP cho câu hỏi đầu tiên (LMS-019).
 */
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { askFamilyAgent, type ClarificationChoice } from "../agent.js";
import { decodeChatImage } from "../chat-image.js";
import { agentModelOptions, createSession, parseArgs } from "./setup.js";

const { flags, rest } = parseArgs(process.argv.slice(2));
const email = typeof flags.as === "string" ? flags.as : "minh@example.com";
const imagePath = typeof flags.image === "string" ? flags.image : null;
let image = imagePath
  ? decodeChatImage({
      mimeType: /\.png$/i.test(imagePath)
        ? "image/png"
        : /\.webp$/i.test(imagePath)
          ? "image/webp"
          : "image/jpeg",
      data: (await readFile(imagePath)).toString("base64"),
    })
  : null;
const session = await createSession({
  noSearch: Boolean(flags["no-search"]),
  memory: Boolean(flags.memory),
});

try {
  const { graph, contentIndex, guide } = await session.graphFor(
    email,
    typeof flags.tree === "string" ? flags.tree : undefined,
  );
  const me = graph.context.mePersonId
    ? graph.person("me").fullName
    : "chưa gắn hồ sơ";
  console.log(
    `Gia phả: ${graph.snapshot.treeName} · hỏi với tư cách ${email} (${me}) · model ${session.gemini.config.chatModel}\n`,
  );

  /** Lựa chọn của lần chatbot hỏi lại gần nhất. */
  let choices: ClarificationChoice[] = [];
  const ask = async (question: string) => {
    const started = Date.now();
    const result = await askFamilyAgent({
      ...agentModelOptions(session.gemini),
      graph,
      contentIndex,
      guide,
      question,
      image,
    });
    image = null; // ảnh chỉ đi kèm câu hỏi đầu tiên
    for (const call of result.trace)
      console.log(
        `  ↳ ${call.name}(${JSON.stringify(call.args)})${call.error ? ` ✗ ${call.error}` : ""}`,
      );
    console.log(`\n${result.answer}\n`);
    choices = result.choices ?? [];
    choices.forEach((choice, i) =>
      console.log(`  [${i + 1}] ${choice.label}  →  ${choice.value}`),
    );
    if (choices.length) console.log("  (gõ số để chọn, hoặc gõ câu khác)\n");
    console.log(
      `  (${result.rounds} vòng tool · ${result.tokens.input}+${result.tokens.output} token · ${((Date.now() - started) / 1000).toFixed(1)}s${result.retries ? ` · thử lại ${result.retries} lần` : ""}${result.model !== session.gemini.config.chatModel ? ` · trả lời bằng ${result.model}` : ""})\n`,
    );
  };

  if (rest.length) await ask(rest.join(" "));
  else {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    for (;;) {
      const typed = (await rl.question("Bạn: ")).trim();
      if (!typed || typed === "exit") break;
      // Gõ số khi chatbot vừa hỏi lại: gửi câu của lựa chọn đó, như bấm nút trên web.
      const picked = /^\d+$/.test(typed) ? choices[Number(typed) - 1] : undefined;
      if (picked) console.log(`  → ${picked.value}`);
      await ask(picked?.value ?? typed);
    }
    rl.close();
  }
} finally {
  await session.close();
}
