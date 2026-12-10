/**
 * Đánh giá phân loại khuôn mặt trên bộ ảnh seed, không ghi DB, không gọi Gemini:
 *
 *   docker compose up -d face-service
 *   npm run faces:eval -w @family-tree/api            # ngưỡng hiện tại (.env hoặc mặc định)
 *   npm run faces:eval -w @family-tree/api -- --sweep # thử nhiều cặp ngưỡng
 *
 * Ảnh có đáp án: bộ ảnh Wikimedia Commons của họ Lê Đình. Ảnh không đáp án: ảnh mẫu Cloudinary
 * của seed cũ, mặt trong đó là người lạ nên mọi lần tự gắn đều là nhầm.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FACE_PHOTOS } from "../../../../prisma/seed-data/face-fixtures/manifest.js";
import { DEMO_IMAGES, demoImageUrl } from "../../../../prisma/seed-data/helpers.js";
import { HttpFaceDetector, faceServiceUrl } from "../face-client.js";
import { evaluate, type EvalPhoto } from "../face-eval.js";
import { thresholdsFromEnv, validThresholds, type FaceThresholds } from "../face-matching.js";
import { createImageFetcher } from "../image-fetch.js";

const CACHE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.cache/face-images");

async function loadPhotos() {
  const detector = new HttpFaceDetector(faceServiceUrl() ?? "http://127.0.0.1:8001");
  const fetchImage = createImageFetcher({ cacheDir: CACHE });
  const photos: Array<EvalPhoto & { chat: boolean }> = [];
  const sources = [
    ...FACE_PHOTOS.map((photo) => ({
      id: photo.id,
      url: photo.url,
      people: photo.people,
      bootstrap: photo.bootstrap,
      hidden: photo.role === "profile-hidden",
      chat: photo.role === "chat",
    })),
    ...DEMO_IMAGES.map((name) => ({ id: `demo:${name}`, url: demoImageUrl(name), people: null, chat: false })),
  ];
  for (const source of sources) {
    try {
      const detected = await detector.detect(await fetchImage(source.url));
      photos.push({ ...source, detected });
    } catch (error) {
      console.warn(`Bỏ qua ${source.id}: ${error instanceof Error ? error.message : error}`);
    }
  }
  return photos;
}

const pct = (part: number, total: number) => (total ? `${Math.round((part / total) * 100)}%` : "-");

function report(photos: Array<EvalPhoto & { chat: boolean }>, t: FaceThresholds, verbose: boolean) {
  const gallery = photos.filter((p) => !p.chat);
  const { counts, details, samples } = evaluate(gallery, t);
  // Ảnh hỏi chatbot: như ảnh tải lên nhưng không ghi gì.
  const chat = evaluate([...gallery.filter((p) => p.bootstrap), ...photos.filter((p) => p.chat)], t);
  if (verbose) {
    console.log(
      `Ngưỡng: gợi ý ${t.suggest}, chắc chắn ${t.confident}, cách biệt ${t.margin}, điểm phát hiện ${t.minDetScore}, mặt tối thiểu ${t.minFacePx}px`,
    );
    console.log(`Mẫu đã xác nhận: ${samples} người. Ảnh: ${gallery.length} (+${photos.length - gallery.length} ảnh hỏi chatbot)\n`);
    console.log(`Gợi ý đúng      ${counts.suggestCorrect} (chắc chắn ${counts.confidentCorrect})`);
    console.log(`Gợi ý SAI       ${counts.suggestWrong} (chắc chắn ${counts.confidentWrong})`);
    console.log(`Chưa xác định   ${counts.unassigned}`);
    console.log(
      `Người tìm được  ${counts.expected - counts.missed}/${counts.expected} (${pct(counts.expected - counts.missed, counts.expected)})`,
    );
    console.log(
      `Hỏi chatbot     đúng ${chat.counts.suggestCorrect} (chắc chắn ${chat.counts.confidentCorrect}), sai ${chat.counts.suggestWrong}`,
    );
    // Mặt mà người giống nhất không có trong ảnh: điểm cao nhất cho biết ngưỡng còn an toàn bao xa.
    const peopleOf = new Map(gallery.map((p) => [p.id, new Set(p.people ?? [])]));
    const impostors = details
      .filter((d) => d.best && !peopleOf.get(d.photo)!.has(d.best.personId))
      .sort((a, b) => b.best!.score - a.best!.score);
    console.log(
      `Người lạ giống nhất: ${impostors.slice(0, 5).map((d) => `${d.photo}#${d.faceIndex}→${d.best!.personId} ${d.best!.score.toFixed(3)}`).join(", ") || "-"}`,
    );
    const wrong = details.filter((d) => d.correct === false);
    if (wrong.length) {
      console.log("\nGợi ý sai:");
      for (const d of wrong) console.log(`  ${d.photo} mặt ${d.faceIndex}: ${d.status} ${d.person} (${d.score?.toFixed(3)})`);
    }
    const near = details
      .filter((d) => d.status === "UNASSIGNED" && d.best && d.best.score >= t.suggest - 0.1)
      .sort((a, b) => b.best!.score - a.best!.score);
    if (near.length) {
      console.log("\nChưa xác định nhưng gần ngưỡng gợi ý:");
      for (const d of near.slice(0, 15))
        console.log(`  ${d.photo} mặt ${d.faceIndex}: giống ${d.best!.personId} nhất (${d.best!.score.toFixed(3)})`);
    }
  }
  return { counts, chat: chat.counts };
}

const photos = await loadPhotos();
const base = thresholdsFromEnv();
if (process.argv.includes("--sweep")) {
  console.log("gợi ý  chắc chắn  gợi ý đúng  gợi ý sai  chắc chắn đúng  chắc chắn sai  tìm được");
  for (let confident = 0.4; confident <= 0.701; confident += 0.05)
    for (let suggest = 0.25; suggest <= confident + 0.001; suggest += 0.05) {
      const t = validThresholds({ ...base, confident: +confident.toFixed(2), suggest: +suggest.toFixed(2) });
      const { counts } = report(photos, t, false);
      console.log(
        `${t.suggest.toFixed(2)}   ${t.confident.toFixed(2)}       ${String(counts.suggestCorrect).padStart(10)}  ${String(counts.suggestWrong).padStart(9)}  ${String(counts.confidentCorrect).padStart(14)}  ${String(counts.confidentWrong).padStart(13)}  ${counts.expected - counts.missed}/${counts.expected}`,
      );
    }
} else report(photos, base, true);
