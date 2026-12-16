import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { normalizeText, ToolError, type FamilyGraph } from "./family-graph.js";
import { noData } from "./tool-result.js";

export const GUIDE_ROLES = ["OWNER", "MEMBER", "GUEST", "ADMIN"] as const;
export type GuideRole = (typeof GUIDE_ROLES)[number];

export type GuideArticle = {
  id: string;
  title: string;
  keywords: string[];
  roles: GuideRole[];
  page: string | null;
  group: string;
  summary: string;
  body: string;
};

export type UserGuide = { articles: GuideArticle[] };

export const MAX_ARTICLE_CHARS = 4500;
export const HELP_FULL_ARTICLES = 2;
const HELP_MORE_ARTICLES = 3;

export const DEFAULT_GUIDE_DIR = fileURLToPath(
  new URL("../../../../../docs/user-guide/", import.meta.url),
);

const ROLE_LABEL: Record<GuideRole, string> = {
  OWNER: "trưởng họ (chủ gia phả)",
  MEMBER: "thành viên đã liên kết hồ sơ",
  GUEST: "khách (chưa liên kết hồ sơ)",
  ADMIN: "quản trị viên hệ thống",
};

type FrontMatter = Record<string, string | string[]>;

const unquote = (value: string) => value.trim().replace(/^"(.*)"$/, "$1").trim();

export function parseFrontMatter(text: string): { meta: FrontMatter; body: string } | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return null;
  const meta: FrontMatter = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const pair = /^([A-Za-z]+):\s*(.*)$/.exec(line.trim());
    if (!pair) continue;
    const [, key, raw] = pair as unknown as [string, string, string];
    const list = /^\[(.*)\]$/.exec(raw.trim());
    meta[key] = list
      ? list[1]!.split(",").map(unquote).filter(Boolean)
      : unquote(raw);
  }
  return { meta, body: text.slice(match[0].length).trim() };
}

type IndexEntry = { group: string; title: string; file: string; summary: string };

export function parseIndex(text: string): IndexEntry[] {
  const entries: IndexEntry[] = [];
  let group = "";
  let inCode = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().startsWith("```")) inCode = !inCode;
    if (inCode) continue;
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) {
      group = heading[1]!.trim();
      continue;
    }
    const entry = /^- \[([^\]]+)\]\(([^)\s]+\.md)\):\s*(.+)$/.exec(line.trim());
    if (entry && group)
      entries.push({ group, title: entry[1]!, file: entry[2]!, summary: entry[3]!.trim() });
  }
  return entries;
}

export function buildGuide(files: Map<string, string>): { guide: UserGuide; problems: string[] } {
  const problems: string[] = [];
  const indexText = files.get("index.md");
  if (indexText === undefined) return { guide: { articles: [] }, problems: ["Thiếu index.md"] };
  const entries = parseIndex(indexText);
  const listed = new Map<string, IndexEntry>();
  for (const entry of entries) {
    if (listed.has(entry.file)) problems.push(`index.md liệt kê ${entry.file} hai lần`);
    listed.set(entry.file, entry);
    if (!files.has(entry.file)) problems.push(`index.md trỏ tới ${entry.file} nhưng không có file này`);
  }

  const articles: GuideArticle[] = [];
  for (const [file, text] of files) {
    if (file === "index.md") continue;
    const entry = listed.get(file);
    if (!entry) {
      problems.push(`${file} chưa có trong index.md`);
      continue;
    }
    const parsed = parseFrontMatter(text);
    if (!parsed) {
      problems.push(`${file} thiếu phần mô tả --- ở đầu file`);
      continue;
    }
    const { meta, body } = parsed;
    const str = (key: string) => (typeof meta[key] === "string" ? (meta[key] as string) : "");
    const list = (key: string) => (Array.isArray(meta[key]) ? (meta[key] as string[]) : []);
    const id = str("id");
    const title = str("title");
    const roles = list("roles");
    const issues = [
      id !== file.replace(/\.md$/, "") && `id "${id}" phải trùng tên file`,
      !title && "thiếu title",
      title && title !== entry.title && `title khác tiêu đề trong index.md ("${entry.title}")`,
      !list("keywords").length && "thiếu keywords",
      !roles.length && "thiếu roles",
      roles.some((r) => !GUIDE_ROLES.includes(r as GuideRole)) &&
        `roles chỉ nhận ${GUIDE_ROLES.join(", ")}`,
      !body && "chưa có nội dung",
      body.length > MAX_ARTICLE_CHARS && `dài ${body.length} ký tự, tối đa ${MAX_ARTICLE_CHARS}`,
    ].filter((issue): issue is string => Boolean(issue));
    if (issues.length) {
      problems.push(`${file}: ${issues.join("; ")}`);
      continue;
    }
    articles.push({
      id,
      title,
      keywords: list("keywords"),
      roles: roles as GuideRole[],
      page: str("page") || null,
      group: entry.group,
      summary: entry.summary,
      body,
    });
  }
  const order = entries.map((e) => e.file.replace(/\.md$/, ""));
  articles.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { guide: { articles }, problems };
}

export async function loadUserGuide(
  dir = DEFAULT_GUIDE_DIR,
  warn: (message: string) => void = () => {},
): Promise<UserGuide | null> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith(".md"));
  } catch {
    warn(`Không đọc được thư mục hướng dẫn sử dụng ${dir}: chatbot sẽ không trả lời câu hỏi về cách dùng ứng dụng.`);
    return null;
  }
  const files = new Map<string, string>();
  for (const name of names) files.set(name, await readFile(`${dir}/${name}`, "utf8"));
  const { guide, problems } = buildGuide(files);
  for (const problem of problems) warn(`Hướng dẫn sử dụng: ${problem}`);
  return guide.articles.length ? guide : null;
}

const STOP_WORDS = new Set(
  (
    "lam sao the nao cach nhu nao o dau cho minh toi ban co khong duoc gi la va cua de muon " +
    "giup voi mot nhung cac hay can phai nay kia do thi ma neu khi nao ai bang vao ra len " +
    "xuong tren duoi trong ngoai roi nhe a oi u vay sao ha chu da dang se van cung moi rat " +
    "gia pha ung dung"
  ).split(" "),
);

const words = (text: string) => normalizeText(text).split(/[^a-z0-9]+/).filter(Boolean);
const padded = (text: string) => ` ${words(text).join(" ")} `;

type Scored = { article: GuideArticle; score: number };

function scoreArticle(article: GuideArticle, query: string[]) {
  const q = ` ${query.join(" ")} `;
  const title = padded(article.title);
  const keywords = article.keywords.map(padded);
  const keywordText = keywords.join(" | ");
  const body = padded(article.body);
  let score = 0;
  for (const keyword of keywords) {
    const size = keyword.trim().split(" ").length;
    if (q.includes(keyword)) score += 4 * size;
  }
  for (let i = 0; i + 1 < query.length; i++) {
    const pair = ` ${query[i]} ${query[i + 1]} `;
    if (STOP_WORDS.has(query[i]!) || STOP_WORDS.has(query[i + 1]!)) continue;
    if (title.includes(pair)) score += 3;
    if (keywordText.includes(pair)) score += 2;
    if (body.includes(pair)) score += 1;
  }
  for (const word of query) {
    if (STOP_WORDS.has(word) || word.length < 2) continue;
    const w = ` ${word} `;
    if (title.includes(w)) score += 1;
    if (keywordText.includes(w)) score += 0.5;
  }
  return score;
}

export function searchGuide(guide: UserGuide, query: string): Scored[] {
  const tokens = words(query);
  if (!tokens.length) return [];
  return guide.articles
    .map((article) => ({ article, score: scoreArticle(article, tokens) }))
    .filter((s) => s.score >= 3)
    .sort((a, b) => b.score - a.score);
}

const pageLink = (graph: FamilyGraph, page: string | null) =>
  page ? page.replaceAll("{treeId}", graph.snapshot.treeId) : null;

export function isAppPageLink(href: string, treeId: string) {
  const path = href.split(/[?#]/)[0]!;
  if (
    [
      "/",
      "/profile",
      "/settings",
      "/settings/kinship",
      "/admin",
      "/admin/users",
      "/admin/trees",
      "/admin/audit-logs",
    ].includes(path)
  )
    return true;
  const views =
    "overview|tree|members|relationships|timeline|archive|faces|chat|book|history|change-requests|permissions|rules";
  return new RegExp(`^/trees/${treeId.replace(/[^\w-]/g, "")}/(${views})$`).test(path);
}

function fullArticle(graph: FamilyGraph, article: GuideArticle) {
  const link = pageLink(graph, article.page);
  return {
    id: article.id,
    title: article.title,
    whoCanDo: article.roles.map((role) => ROLE_LABEL[role]),
    ...(link ? { link } : {}),
    content: article.body,
  };
}

const brief = (article: GuideArticle) => ({ id: article.id, title: article.title, summary: article.summary });

function index(guide: UserGuide) {
  return guide.articles.map(brief);
}

export function getHelp(guide: UserGuide, graph: FamilyGraph, args: Record<string, unknown>) {
  const role = graph.context.viewer?.role ?? "GUEST";
  const asker = { yourRole: ROLE_LABEL[role] };
  const rules =
    'Chỉ hướng dẫn theo "content", dùng đúng tên nút, tên trang trong đó; không tự thêm bước. Việc chỉ một số vai trò làm được thì so với yourRole (cần quyền chi tiết như quản lý nhánh, tạo sự kiện thì gọi get_my_info) và nói rõ người hỏi có làm được không, không thì nhờ ai. Câu hỏi về sửa, xóa hồ sơ của một người cụ thể: gọi get_person của người đó trước khi trả lời và nói rõ người hỏi có sửa được không theo askerCanEditProfile (không nói chung chung "nếu bạn là…"); không sửa được thì nói cần nhờ ai theo whoCanEdit của người đó.';

  if (typeof args.id === "string" && args.id) {
    const article = guide.articles.find((a) => a.id === args.id);
    if (!article)
      throw new ToolError(`Không có bài hướng dẫn id "${args.id}". Các id: ${guide.articles.map((a) => a.id).join(", ")}`);
    return { ...asker, articles: [fullArticle(graph, article)], note: rules };
  }

  const query = typeof args.query === "string" ? args.query.trim() : "";
  if (!query)
    return {
      ...asker,
      index: index(guide),
      note: 'Mục lục hướng dẫn. Gọi lại với id của bài cần đọc, hoặc với query là việc người dùng muốn làm.',
    };

  const found = searchGuide(guide, query);
  if (!found.length)
    return {
      ...asker,
      ...noData(
        "Hướng dẫn sử dụng chưa có bài nào khớp với câu hỏi này. Xem mục lục: nếu có bài liên quan thì gọi lại với id của bài đó. Không có thì nói rõ hướng dẫn sử dụng chưa có nội dung này (có thể ứng dụng chưa có chức năng đó), không tự bịa cách làm hay tên nút.",
      ),
      index: index(guide),
    };

  const top = found[0]!.score;
  const full = found.filter((s, i) => i < HELP_FULL_ARTICLES && s.score >= top / 2);
  const more = found.slice(full.length, full.length + HELP_MORE_ARTICLES);
  return {
    ...asker,
    articles: full.map((s) => fullArticle(graph, s.article)),
    ...(more.length ? { otherArticles: more.map((s) => brief(s.article)) } : {}),
    note: `${rules} Bài trong otherArticles có thể đúng hơn: đọc bằng get_help với id.`,
  };
}
