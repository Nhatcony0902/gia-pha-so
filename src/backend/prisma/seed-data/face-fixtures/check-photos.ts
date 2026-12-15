/**
 * Kiểm tra ảnh trong manifest còn tải được từ Wikimedia (cần mạng, không nằm trong `npm test`):
 *   npx tsx prisma/seed-data/face-fixtures/check-photos.ts   (trong src/backend)
 */
import { DEFAULT_USER_AGENT } from "../../../src/modules/faces/image-fetch.js";
import { FACE_PHOTOS } from "./manifest.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let broken = 0;
for (const photo of FACE_PHOTOS) {
  await sleep(800);
  const response = await fetch(photo.url, { method: "HEAD", headers: { "user-agent": DEFAULT_USER_AGENT } }).catch(
    () => null,
  );
  const ok = Boolean(response?.ok && response.headers.get("content-type")?.startsWith("image/"));
  if (!ok) {
    broken += 1;
    console.log(`  LỖI ${photo.id} (${response?.status ?? "không kết nối"}): ${photo.url}`);
  }
}
console.log(broken ? `${broken}/${FACE_PHOTOS.length} ảnh không tải được` : `${FACE_PHOTOS.length} ảnh đều tải được`);
process.exitCode = broken ? 1 : 0;
