import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

/**
 * Lấy tiêu đề, tên trang và ảnh xem trước của một liên kết người dùng thêm vào kho.
 *
 * Máy chủ tự gửi request tới địa chỉ người dùng nhập nên phải chặn SSRF: chỉ http/https cổng
 * mặc định, địa chỉ IP được kiểm tra ngay lúc kết nối (lookup của socket, nên đổi DNS giữa chừng
 * cũng không qua được), chặn mọi dải nội bộ, tối đa 3 lần chuyển hướng, 5 giây, 512 KB.
 * Lỗi bất kỳ thì trả null: liên kết vẫn được lưu, chỉ không có xem trước.
 */

const TIMEOUT_MS = 5_000;
const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["2001:db8::", 32],
  ["64:ff9b::", 96],
] as const)
  blocked.addSubnet(address, prefix, "ipv6");

/** Địa chỉ ra Internet công cộng. IPv4 nhúng trong IPv6 (::ffff:a.b.c.d) kiểm tra theo IPv4. */
export function isPublicAddress(address: string) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return !blocked.check(address, "ipv6");
  return false;
}

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/** Phân giải tên miền cho socket, từ chối nếu có địa chỉ nội bộ. Dùng chung cho tải ảnh sách gia phả. */
export function safeLookup(
  hostname: string,
  options: { all?: boolean; family?: number },
  callback: LookupCallback,
) {
  dnsLookup(hostname, { family: options.family, all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    const list = addresses as LookupAddress[];
    if (!list.length || list.some((entry) => !isPublicAddress(entry.address)))
      return callback(
        Object.assign(new Error("Địa chỉ không được phép"), { code: "EBLOCKED" }),
        "",
      );
    if (options.all) return callback(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
}

/** Chỉ http/https, cổng mặc định, không kèm tài khoản trong URL. */
export function allowedUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port && !["80", "443"].includes(url.port)) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) return null;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local"))
    return null;
  return url;
}

type FetchResult = { status: number; location?: string; html?: string };

function fetchOnce(url: URL): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.request(
      url,
      {
        method: "GET",
        lookup: safeLookup as never,
        timeout: TIMEOUT_MS,
        headers: {
          "User-Agent": "GiaPhaSo-LinkPreview/1.0",
          Accept: "text/html,application/xhtml+xml",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          return resolve({ status, location: response.headers.location });
        }
        const type = String(response.headers["content-type"] ?? "");
        if (status !== 200 || !/text\/html|application\/xhtml/i.test(type)) {
          response.resume();
          return resolve({ status });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            chunks.push(chunk.subarray(0, chunk.length - (size - MAX_BYTES)));
            response.destroy();
            return;
          }
          chunks.push(chunk);
        });
        const finish = () =>
          resolve({ status, html: Buffer.concat(chunks).toString("utf8") });
        response.on("end", finish);
        response.on("close", finish);
        response.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
    request.end();
  });
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const value =
        code[1]?.toLowerCase() === "x"
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x110000
        ? String.fromCodePoint(value)
        : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

const clean = (value: string | undefined, max: number) => {
  const text = value ? decodeEntities(value).replace(/\s+/g, " ").trim() : "";
  return text ? text.slice(0, max) : null;
};

function attribute(tag: string, name: string) {
  const match = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  ).exec(tag);
  return match ? (match[1] ?? match[2] ?? match[3]) : undefined;
}

export type LinkPreview = {
  title: string | null;
  siteName: string | null;
  imageUrl: string | null;
};

/** Đọc thẻ og:*, twitter:* và <title> trong HTML. Ảnh chỉ nhận https. */
export function parseLinkPreview(html: string, baseUrl: string): LinkPreview {
  const head = html.slice(0, MAX_BYTES);
  const meta = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attribute(tag, "property") ?? attribute(tag, "name"))?.toLowerCase();
    const content = attribute(tag, "content");
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  let imageUrl: string | null = null;
  const image = meta.get("og:image") ?? meta.get("twitter:image");
  if (image)
    try {
      const resolved = new URL(decodeEntities(image.trim()), baseUrl);
      if (resolved.protocol === "https:") imageUrl = resolved.toString().slice(0, 1000);
    } catch {
      imageUrl = null;
    }
  return {
    title: clean(meta.get("og:title") ?? meta.get("twitter:title") ?? titleTag, 300),
    siteName: clean(meta.get("og:site_name"), 120),
    imageUrl,
  };
}

export async function fetchLinkPreview(value: string): Promise<LinkPreview | null> {
  let url = allowedUrl(value);
  try {
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
      const result = await fetchOnce(url);
      if (result.location) {
        url = allowedUrl(new URL(result.location, url).toString());
        continue;
      }
      return result.html ? parseLinkPreview(result.html, url.toString()) : null;
    }
  } catch {
    return null;
  }
  return null;
}
