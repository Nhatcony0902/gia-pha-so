/**
 * Chọn ảnh khuôn mặt cho seed họ Lê Đình từ Wikimedia Commons (chỉ ảnh public domain, CC0, CC BY,
 * CC BY-SA) và ghi `manifest.json`. Chạy một lần khi soạn seed, kết quả được commit:
 *
 *   docker compose up -d face-service
 *   npx tsx prisma/seed-data/face-fixtures/select-photos.ts
 *
 * Mười người thật trên Commons (phi hành gia NASA, ảnh của chính phủ Mỹ nên là public domain) đóng
 * vai mười người trong họ Lê Đình. Seed không ghi tên người thật: tên thật chỉ nằm ở đây và trong
 * manifest để kiểm tra nhãn.
 *
 * Nhãn "ai có trong ảnh" lấy từ thể loại (category) của Commons do người soạn. Ảnh chỉ được chọn
 * khi nhãn khớp với số mặt tìm thấy và với ảnh mẫu của từng người, để đáp án tin cậy. Mọi request
 * tới Wikimedia được giãn cách và lưu cache trong `.cache/face-fixtures`.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.resolve(HERE, "../../../.cache/face-fixtures");
const FACE_SERVICE = process.env.FACE_SERVICE_URL ?? "http://127.0.0.1:8001";
const UA = "GiaPhaSo/0.1 (https://github.com/Nhatcony0902/gia-pha-so; selecting face test photos)";
const ALLOWED_LICENSE = /^(public domain|cc0|cc by(-sa)? [0-9.]+( [a-z]+)?)$/i;
const THUMB_WIDTH = 1024;

/** Người Lê Đình (key trong le-dinh-family.ts) ↔ thể loại Commons của người đóng vai. */
export const CAST = [
  { person: "tho", category: "Donald Pettit" },
  { person: "hoa", category: "Zena Cardman" },
  { person: "hung", category: "Barry Wilmore" },
  { person: "minh", category: "Nick Hague" },
  { person: "thuy", category: "Anne McClain" },
  { person: "huong", category: "Jessica Meir" },
  { person: "nam", category: "Jeremy Hansen" },
  { person: "anh", category: "Christina Koch" },
  { person: "linh", category: "Nichole Stilwell" },
  { person: "phong", category: "Victor J. Glover" },
] as const;
/** Xuất hiện trong ảnh nhóm nhưng không có trong họ: mặt của người này không được tự gắn cho ai. */
const STRANGERS = ["Gregory R. Wiseman"] as const;
const CATEGORIES = [...CAST.map((c) => c.category), ...STRANGERS];
/**
 * Loại sau khi xem ảnh ghép: áp phích, ảnh có chữ tên người thật cỡ lớn, ảnh chụp màn hình chiếu.
 * Ảnh seed không được để lộ tên người đóng vai.
 */
const EXCLUDE = [/poster/i, /thumbnail/i, /nasdaq/i, /billboard/i, /190409-F-SO188-9002/];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 24);
const cacheFile = (...parts: string[]) => {
  const file = path.join(CACHE, ...parts);
  mkdirSync(path.dirname(file), { recursive: true });
  return file;
};
function cached<T>(file: string, make: () => Promise<T>): Promise<T> {
  if (existsSync(file)) return Promise.resolve(JSON.parse(readFileSync(file, "utf8")) as T);
  return make().then((value) => {
    writeFileSync(file, JSON.stringify(value));
    return value;
  });
}

async function commons(params: Record<string, string>) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(2500);
    const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ format: "json", maxlag: "5", ...params })}`;
    const response = await fetch(url, { headers: { "user-agent": UA } });
    const text = await response.text();
    if (text.startsWith("{")) {
      const body = JSON.parse(text);
      if (!body.error) return body;
    }
    console.warn(`  Commons trả ${response.status}, chờ rồi thử lại`);
    await sleep(15_000 * (attempt + 1));
  }
  throw new Error("Không gọi được API Commons");
}

/** Ảnh JPEG có giấy phép tự do trong thể loại và các thể loại con một cấp. */
async function filesOf(category: string): Promise<string[]> {
  return cached(cacheFile("commons", `${hash(category)}.json`), async () => {
    const sub = await commons({
      action: "query",
      list: "categorymembers",
      cmtitle: `Category:${category}`,
      cmtype: "subcat",
      cmlimit: "100",
    });
    const names = [
      category,
      ...(sub.query?.categorymembers ?? [])
        .map((m: { title: string }) => m.title.replace(/^Category:/, ""))
        .filter((name: string) => !/signature|patch|insignia/i.test(name))
        .slice(0, 12),
    ];
    const titles = new Set<string>();
    for (const name of names) {
      let cont: Record<string, string> | null = {};
      do {
        const body = await commons({
          action: "query",
          generator: "categorymembers",
          gcmtitle: `Category:${name}`,
          gcmtype: "file",
          gcmlimit: "200",
          prop: "imageinfo",
          iiprop: "mime|extmetadata",
          iiextmetadatafilter: "LicenseShortName",
          ...cont,
        });
        for (const page of Object.values(body.query?.pages ?? {}) as any[]) {
          const info = page.imageinfo?.[0];
          const license = String(info?.extmetadata?.LicenseShortName?.value ?? "").trim();
          if (info && /jpeg/.test(info.mime) && ALLOWED_LICENSE.test(license)) titles.add(page.title);
        }
        cont = body.continue ?? null;
      } while (cont && titles.size < 400);
    }
    return [...titles];
  });
}

type FileInfo = {
  title: string;
  page: string;
  url: string;
  width: number;
  height: number;
  bytes: number | null;
  license: string;
  author: string;
};

const stripHtml = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, " ").trim();
const cleanUrl = (url: string) => url.replace(/\?utm_[^#]*$/, "");

async function infoOf(titles: string[]): Promise<Map<string, FileInfo>> {
  const result = new Map<string, FileInfo>();
  for (let start = 0; start < titles.length; start += 50) {
    const batch = titles.slice(start, start + 50);
    const rows = await cached(cacheFile("info", `${hash(batch.join("|"))}.json`), async () => {
      const body = await commons({
        action: "query",
        titles: batch.join("|"),
        prop: "imageinfo",
        iiprop: "url|size|extmetadata",
        iiurlwidth: String(THUMB_WIDTH),
        iiextmetadatafilter: "LicenseShortName|Artist",
      });
      return (Object.values(body.query?.pages ?? {}) as any[]).flatMap((page): FileInfo[] => {
        const info = page.imageinfo?.[0];
        if (!info?.thumburl) return [];
        return [
          {
            title: page.title,
            page: info.descriptionurl,
            url: cleanUrl(info.thumburl),
            width: info.thumbwidth,
            height: info.thumbheight,
            bytes: null,
            license: String(info.extmetadata?.LicenseShortName?.value ?? "").trim(),
            author: stripHtml(String(info.extmetadata?.Artist?.value ?? "")).slice(0, 200) || "Không rõ",
          },
        ];
      });
    });
    for (const row of rows) result.set(row.title, row);
  }
  return result;
}

type Face = { bbox: { x: number; y: number; w: number; h: number }; score: number; embedding: number[] };
type Analysis = { width: number; height: number; bytes: number; faces: Face[] };

async function analyze(file: FileInfo): Promise<Analysis | null> {
  return cached(cacheFile("faces", `${hash(file.url)}.json`), async () => {
    const imageFile = cacheFile("images", `${hash(file.url)}.jpg`);
    let image: Buffer;
    if (existsSync(imageFile)) image = readFileSync(imageFile);
    else {
      await sleep(1500);
      const response = await fetch(file.url, { headers: { "user-agent": UA } });
      if (!response.ok) {
        console.warn(`  Không tải được ${file.title}: ${response.status}`);
        return null;
      }
      image = Buffer.from(await response.arrayBuffer());
      writeFileSync(imageFile, image);
    }
    const response = await fetch(`${FACE_SERVICE}/detect`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: new Uint8Array(image),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { width: number; height: number; faces: Face[] };
    return { width: body.width, height: body.height, bytes: image.length, faces: body.faces };
  });
}

const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i]!, 0);
function unit(vector: number[]) {
  const norm = Math.sqrt(dot(vector, vector)) || 1;
  return vector.map((value) => value / norm);
}
const faceSide = (face: Face, a: Analysis) => Math.min(face.bbox.w * a.width, face.bbox.h * a.height);
/** Mặt đủ rõ, đủ lớn: như ngưỡng mặc định của ứng dụng. */
const usable = (face: Face, a: Analysis) => face.score >= 0.6 && faceSide(face, a) >= 36;

type Candidate = FileInfo & { tags: string[]; analysis: Analysis };

async function main() {
  console.log("1. Danh sách ảnh theo thể loại");
  const tagsOf = new Map<string, Set<string>>();
  for (const category of CATEGORIES) {
    const titles = await filesOf(category);
    console.log(`   ${category}: ${titles.length}`);
    for (const title of titles) {
      if (!tagsOf.has(title)) tagsOf.set(title, new Set());
      tagsOf.get(title)!.add(category);
    }
  }
  // Ảnh một người: 20 ảnh mỗi người. Ảnh nhiều người: mọi tổ hợp, tối đa 25 ảnh mỗi tổ hợp.
  const chosen: string[] = [];
  const perSolo = new Map<string, number>();
  const perCombo = new Map<string, number>();
  for (const [title, tags] of [...tagsOf].sort(([a], [b]) => a.localeCompare(b))) {
    const key = [...tags].sort().join("+");
    if (tags.size === 1) {
      const count = perSolo.get(key) ?? 0;
      if (count >= 35) continue;
      perSolo.set(key, count + 1);
    } else {
      const count = perCombo.get(key) ?? 0;
      if (count >= 25) continue;
      perCombo.set(key, count + 1);
    }
    chosen.push(title);
  }
  console.log(`2. Thông tin ${chosen.length} ảnh`);
  const infos = await infoOf(chosen);
  console.log("3. Tải ảnh thu nhỏ và tìm mặt (face-service)");
  const candidates: Candidate[] = [];
  let index = 0;
  for (const title of chosen) {
    index += 1;
    const info = infos.get(title);
    if (!info || !ALLOWED_LICENSE.test(info.license) || EXCLUDE.some((rule) => rule.test(title))) continue;
    const analysis = await analyze(info);
    if (index % 25 === 0) console.log(`   ${index}/${chosen.length}`);
    if (analysis) candidates.push({ ...info, tags: [...tagsOf.get(title)!], analysis });
  }

  console.log("4. Ảnh mẫu của từng người");
  const reference = new Map<string, number[]>();
  for (const category of CATEGORIES) {
    const solos = candidates.filter(
      (c) => c.tags.length === 1 && c.tags[0] === category && c.analysis.faces.filter((f) => usable(f, c.analysis)).length === 1,
    );
    const vectors = solos.map((c) => c.analysis.faces.find((f) => usable(f, c.analysis))!.embedding);
    if (vectors.length < 3) throw new Error(`${category}: chỉ có ${vectors.length} ảnh một mặt`);
    let mean = unit(vectors[0]!.map((_, i) => vectors.reduce((s, v) => s + v[i]!, 0)));
    // Bỏ ảnh lạc (gắn nhầm thể loại) rồi tính lại.
    const inliers = vectors.filter((v) => dot(v, mean) >= 0.45);
    mean = unit(inliers[0]!.map((_, i) => inliers.reduce((s, v) => s + v[i]!, 0)));
    reference.set(category, mean);
    console.log(`   ${category}: ${inliers.length}/${vectors.length} ảnh một mặt khớp nhau`);
  }

  /** Gán mặt cho người được gắn thẻ: mỗi người một mặt, đủ giống ảnh mẫu, không mặt nào giống người khác hơn. */
  function label(c: Candidate) {
    const faces = c.analysis.faces.map((f, i) => ({ f, i })).filter(({ f }) => usable(f, c.analysis));
    const pairs = faces
      .flatMap(({ f, i }) => c.tags.map((tag) => ({ i, tag, score: dot(f.embedding, reference.get(tag)!) })))
      .sort((a, b) => b.score - a.score);
    const byFace = new Map<number, string>();
    const used = new Set<string>();
    for (const pair of pairs) {
      if (pair.score < 0.4 || byFace.has(pair.i) || used.has(pair.tag)) continue;
      byFace.set(pair.i, pair.tag);
      used.add(pair.tag);
    }
    // Mặt không được gắn mà lại rất giống một người trong vai: nhãn thiếu, bỏ ảnh.
    const suspicious = faces.some(
      ({ f, i }) => !byFace.has(i) && CATEGORIES.some((cat) => dot(f.embedding, reference.get(cat)!) >= 0.4),
    );
    return { complete: used.size === c.tags.length && !suspicious, usableFaces: faces.length, byFace };
  }

  const labelled = candidates.map((c) => ({ c, ...label(c) })).filter((row) => row.complete);
  const solo = (category: string) =>
    labelled
      .filter((row) => row.c.tags.length === 1 && row.c.tags[0] === category && row.usableFaces === 1)
      .map((row) => {
        const face = [...row.byFace.keys()].map((i) => row.c.analysis.faces[i]!)[0]!;
        return { ...row, similarity: dot(face.embedding, reference.get(category)!), side: faceSide(face, row.c.analysis) };
      });

  console.log("5. Chọn ảnh");
  type Pick = { c: Candidate; role: string; people: string[]; bootstrap?: string; event?: string };
  const picks: Pick[] = [];
  const usedTitles = new Set<string>();
  const take = (pick: Pick) => {
    usedTitles.add(pick.c.title);
    picks.push(pick);
  };
  const personOf = (category: string): string | null =>
    CAST.find((c) => c.category === category)?.person ?? null;
  for (const { category, person } of CAST) {
    const options = solo(category).sort((a, b) => b.similarity - a.similarity);
    if (options.length < 3) throw new Error(`${category}: chỉ có ${options.length} ảnh một mặt dùng được`);
    // Mẫu: mặt to, giống ảnh mẫu nhất. Các ảnh khác: một ảnh dễ, một ảnh khó (ít giống nhất); người
    // có nhiều ảnh thì thêm một ảnh hồ sơ ẩn hoặc một ảnh để hỏi chatbot.
    const bootstrap = [...options.slice(0, 4)].sort((a, b) => b.side - a.side)[0]!;
    take({ c: bootstrap.c, role: "profile", people: [person], bootstrap: person });
    const rest = options.filter((o) => !usedTitles.has(o.c.title));
    take({ c: rest[0]!.c, role: "archive", people: [person] });
    take({ c: rest[rest.length - 1]!.c, role: "archive", people: [person] });
    const spare = rest.slice(1, -1);
    if ((person === "minh" || person === "thuy" || person === "tho") && spare.length)
      take({ c: spare.shift()!.c, role: "profile-hidden", people: [person] });
    if ((person === "tho" || person === "anh" || person === "nam" || person === "huong") && spare.length)
      take({ c: spare[Math.floor(spare.length / 2)]!.c, role: "chat", people: [person] });
  }
  for (const stranger of STRANGERS) {
    const options = solo(stranger).sort((a, b) => b.similarity - a.similarity);
    if (options[0]) take({ c: options[0].c, role: "archive", people: [] });
    if (options[1]) take({ c: options[1].c, role: "chat", people: [] });
  }
  // Ảnh nhóm: lần lượt chọn ảnh giúp nhiều người chưa có ảnh nhóm nhất, rồi thêm cho đủ.
  const groups = labelled
    .filter((row) => row.c.tags.length >= 2 && row.usableFaces >= 2 && row.usableFaces <= 8 && !usedTitles.has(row.c.title))
    .map((row) => ({ ...row, people: row.c.tags.map(personOf).filter((p): p is string => Boolean(p)) }))
    .filter((row) => row.people.length >= 2);
  const inGroup = new Map<string, number>();
  const groupPicks: typeof groups = [];
  while (groupPicks.length < 14) {
    const next = groups
      .filter((g) => !groupPicks.includes(g))
      .map((g) => ({ g, gain: g.people.filter((p) => !inGroup.get(p)).length * 10 - g.people.reduce((s, p) => s + (inGroup.get(p) ?? 0), 0) + g.people.length }))
      .sort((a, b) => b.gain - a.gain || a.g.c.title.localeCompare(b.g.c.title))[0];
    if (!next) break;
    groupPicks.push(next.g);
    for (const p of next.g.people) inGroup.set(p, (inGroup.get(p) ?? 0) + 1);
  }
  for (const g of groupPicks) take({ c: g.c, role: "group", people: g.people });
  const missing = CAST.filter((c) => !inGroup.get(c.person)).map((c) => c.person);
  if (missing.length) console.warn(`   Chưa có ảnh nhóm: ${missing.join(", ")}`);

  const manifest = {
    note:
      "Sinh bởi select-photos.ts. Ảnh Wikimedia Commons, người đóng vai họ Lê Đình. 'people' là người Lê Đình có trong ảnh (key của le-dinh-family.ts); mặt khác trong ảnh là người ngoài họ.",
    photos: picks.map((pick, i) => ({
      id: `${String(i + 1).padStart(2, "0")}-${pick.role}`,
      role: pick.role,
      people: pick.people,
      ...(pick.bootstrap ? { bootstrap: pick.bootstrap } : {}),
      faces: pick.c.analysis.faces.filter((f) => usable(f, pick.c.analysis)).length,
      url: pick.c.url,
      width: pick.c.analysis.width,
      height: pick.c.analysis.height,
      bytes: pick.c.analysis.bytes,
      source: pick.c.page,
      license: pick.c.license,
      author: pick.c.author,
      commonsTitle: pick.c.title,
      cast: pick.c.tags,
    })),
  };
  writeFileSync(path.join(HERE, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const roles = new Map<string, number>();
  for (const pick of picks) roles.set(pick.role, (roles.get(pick.role) ?? 0) + 1);
  console.log(`   ${picks.length} ảnh: ${[...roles].map(([r, n]) => `${r}=${n}`).join(", ")}`);
  for (const { person } of CAST)
    console.log(`   ${person}: ${picks.filter((p) => p.people.includes(person)).length} ảnh, ${inGroup.get(person) ?? 0} ảnh nhóm`);
}

await main();
