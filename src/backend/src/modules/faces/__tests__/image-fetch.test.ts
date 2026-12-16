import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { FaceServiceError } from "../face-client.js";
import {
  DEFAULT_USER_AGENT,
  FETCH_MAX_BYTES,
  allowedImageHosts,
  createImageFetcher,
  detectionUrl,
} from "../image-fetch.js";

const HOSTS = ["res.cloudinary.com", "upload.wikimedia.org"];
const PHOTO = "https://upload.wikimedia.org/a/anh-ho-ho.jpg";
const CLOUDINARY = "https://res.cloudinary.com/demo/image/upload/v1/gia-pha/ong-noi.jpg";

const originalFetch = globalThis.fetch;
let requests: Array<{ url: string; init: RequestInit }>;
let reply: (url: string) => Promise<Response>;

const image = (bytes: Uint8Array<ArrayBuffer> | string, init: ResponseInit = {}, finalUrl?: string) => {
  const response = new Response(bytes, { status: 200, ...init });
  if (finalUrl !== undefined) Object.defineProperty(response, "url", { value: finalUrl });
  return response;
};

beforeEach(() => {
  requests = [];
  reply = async (url) => image("JPEGDATA", {}, url);
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init: init ?? {} });
    return reply(url);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const fetchError = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof FaceServiceError, String(error));
    return error;
  }
  assert.fail("phải ném FaceServiceError");
};

describe("detectionUrl", () => {
  it("thêm biến đổi giới hạn kích thước cho ảnh Cloudinary", () => {
    assert.equal(
      detectionUrl(CLOUDINARY),
      "https://res.cloudinary.com/demo/image/upload/c_limit,w_1600,h_1600,f_jpg,q_90/v1/gia-pha/ong-noi.jpg",
    );
  });

  it("giữ nguyên URL không phải ảnh upload của Cloudinary", () => {
    assert.equal(detectionUrl(PHOTO), PHOTO);
    const video = "https://res.cloudinary.com/demo/video/upload/v1/clip.mp4";
    assert.equal(detectionUrl(video), video);
  });
});

describe("allowedImageHosts", () => {
  it("mặc định Cloudinary và Wikimedia", () => {
    assert.deepEqual(allowedImageHosts({}), ["res.cloudinary.com", "upload.wikimedia.org", "thumb.wikimedia.org"]);
    assert.deepEqual(allowedImageHosts({ FACE_FETCH_HOSTS: "  " }), allowedImageHosts({}));
  });

  it("đọc FACE_FETCH_HOSTS, bỏ khoảng trắng, đổi chữ thường, bỏ mục rỗng", () => {
    assert.deepEqual(allowedImageHosts({ FACE_FETCH_HOSTS: " A.example.com, ,b.example.com," }), [
      "a.example.com",
      "b.example.com",
    ]);
  });
});

describe("createImageFetcher", () => {
  const fetcher = () => createImageFetcher({ hosts: HOSTS, userAgent: "GiaPhaTest/1" });

  it("tải ảnh https từ host được phép, gửi user-agent và accept", async () => {
    const buffer = await fetcher()(PHOTO);
    assert.equal(buffer.toString(), "JPEGDATA");
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.url, PHOTO);
    assert.deepEqual(requests[0]!.init.headers, { "user-agent": "GiaPhaTest/1", accept: "image/*" });
    assert.equal(requests[0]!.init.redirect, "follow");
  });

  it("ảnh Cloudinary được tải qua detectionUrl", async () => {
    await fetcher()(CLOUDINARY);
    assert.equal(requests[0]!.url, detectionUrl(CLOUDINARY));
  });

  it("không có userAgent thì dùng FACE_FETCH_USER_AGENT, rồi mới tới mặc định", async () => {
    const saved = process.env.FACE_FETCH_USER_AGENT;
    try {
      process.env.FACE_FETCH_USER_AGENT = "EnvAgent/2";
      await createImageFetcher({ hosts: HOSTS })(PHOTO);
      delete process.env.FACE_FETCH_USER_AGENT;
      await createImageFetcher({ hosts: HOSTS })(PHOTO);
    } finally {
      if (saved === undefined) delete process.env.FACE_FETCH_USER_AGENT;
      else process.env.FACE_FETCH_USER_AGENT = saved;
    }
    const agents = requests.map((request) => (request.init.headers as Record<string, string>)["user-agent"]);
    assert.deepEqual(agents, ["EnvAgent/2", DEFAULT_USER_AGENT]);
  });

  it("từ chối http, host lạ và URL hỏng mà không gọi fetch", async () => {
    const cases: Array<[string, string]> = [
      ["http://upload.wikimedia.org/a.jpg", "Không tải ảnh từ upload.wikimedia.org"],
      ["https://evil.example.com/a.jpg", "Không tải ảnh từ evil.example.com"],
      ["https://upload.wikimedia.org.evil.com/a.jpg", "Không tải ảnh từ upload.wikimedia.org.evil.com"],
      ["không phải url", "Đường dẫn ảnh không hợp lệ"],
    ];
    for (const [url, message] of cases) {
      const error = await fetchError(fetcher()(url));
      assert.equal(error.permanent, true, url);
      assert.equal(error.message, message);
    }
    assert.equal(requests.length, 0);
  });

  it("host so khớp không phân biệt hoa thường", async () => {
    const buffer = await fetcher()("https://UPLOAD.Wikimedia.org/a.jpg");
    assert.equal(buffer.toString(), "JPEGDATA");
  });

  it("kiểm lại host sau khi chuyển hướng", async () => {
    reply = async () => image("JPEGDATA", {}, "https://evil.example.com/a.jpg");
    const error = await fetchError(fetcher()(PHOTO));
    assert.equal(error.permanent, true);
    assert.equal(error.message, "Không tải ảnh từ evil.example.com");

    reply = async () => image("JPEGDATA", {}, "http://upload.wikimedia.org/a.jpg");
    assert.equal((await fetchError(fetcher()(PHOTO))).permanent, true);

    reply = async () => image("REDIRECTED", {}, "https://res.cloudinary.com/demo/image/upload/x.jpg");
    assert.equal((await fetcher()(PHOTO)).toString(), "REDIRECTED");
  });

  it("response.url rỗng thì kiểm theo URL ban đầu", async () => {
    reply = async () => image("JPEGDATA", {}, "");
    assert.equal((await fetcher()(PHOTO)).toString(), "JPEGDATA");
  });

  it("content-length vượt FETCH_MAX_BYTES: lỗi vĩnh viễn, không đọc thân", async () => {
    let response: Response | undefined;
    reply = async (url) =>
      (response = image("small", { headers: { "content-length": String(FETCH_MAX_BYTES + 1) } }, url));
    const error = await fetchError(fetcher()(PHOTO));
    assert.equal(error.permanent, true);
    assert.equal(error.message, "Ảnh quá lớn");
    assert.equal(response!.bodyUsed, false);
  });

  it("thân thật vượt FETCH_MAX_BYTES dù header khai nhỏ: lỗi vĩnh viễn", async () => {
    reply = async (url) =>
      image(new Uint8Array(FETCH_MAX_BYTES + 1), { headers: { "content-length": "10" } }, url);
    const error = await fetchError(fetcher()(PHOTO));
    assert.equal(error.permanent, true);
    assert.equal(error.message, "Ảnh quá lớn");
  });

  it("thân đúng bằng FETCH_MAX_BYTES vẫn nhận", async () => {
    reply = async (url) => image(new Uint8Array(FETCH_MAX_BYTES), {}, url);
    assert.equal((await fetcher()(PHOTO)).length, FETCH_MAX_BYTES);
  });

  it("thân rỗng: lỗi vĩnh viễn", async () => {
    reply = async (url) => image("", {}, url);
    const error = await fetchError(fetcher()(PHOTO));
    assert.equal(error.permanent, true);
    assert.equal(error.message, "Ảnh rỗng");
  });

  it("4xx (trừ 429) là lỗi vĩnh viễn; 429 và 5xx là lỗi tạm thời", async () => {
    const expected: Array<[number, boolean]> = [
      [400, true],
      [403, true],
      [404, true],
      [410, true],
      [429, false],
      [500, false],
      [503, false],
    ];
    for (const [status, permanent] of expected) {
      reply = async (url) => image("err", { status }, url);
      const error = await fetchError(fetcher()(PHOTO));
      assert.equal(error.permanent, permanent, String(status));
      assert.equal(error.message, `Tải ảnh lỗi ${status}`);
    }
  });

  it("lỗi mạng là lỗi tạm thời", async () => {
    reply = async () => {
      throw new TypeError("fetch failed");
    };
    const error = await fetchError(fetcher()(PHOTO));
    assert.equal(error.permanent, false);
    assert.equal(error.message, "Không tải được ảnh: fetch failed");
  });

  it("truyền signal xuống fetch", async () => {
    const controller = new AbortController();
    await fetcher()(PHOTO, controller.signal);
    const signal = requests[0]!.init.signal!;
    assert.equal(signal.aborted, false);
    controller.abort();
    assert.equal(signal.aborted, true);
  });

  describe("cacheDir", () => {
    let root: string;

    before(async () => {
      root = await mkdtemp(path.join(os.tmpdir(), "gia-pha-face-cache-"));
    });

    after(async () => {
      await rm(root, { recursive: true, force: true });
    });

    const cached = (dir: string) => createImageFetcher({ hosts: HOSTS, userAgent: "GiaPhaTest/1", cacheDir: dir });
    const fileOf = (dir: string, url: string) =>
      path.join(dir, `${createHash("sha256").update(detectionUrl(url)).digest("hex")}.img`);

    it("lần đầu tải và ghi cache theo sha256 của detectionUrl, lần sau đọc cache", async () => {
      const dir = path.join(root, "a", "nested");
      const first = await cached(dir)(CLOUDINARY);
      assert.equal(first.toString(), "JPEGDATA");
      assert.equal((await readFile(fileOf(dir, CLOUDINARY))).toString(), "JPEGDATA");
      assert.deepEqual(await readdir(dir), [path.basename(fileOf(dir, CLOUDINARY))]);
      const second = await cached(dir)(CLOUDINARY);
      assert.equal(second.toString(), "JPEGDATA");
      assert.equal(requests.length, 1);
    });

    it("lỗi tải không ghi cache", async () => {
      const dir = path.join(root, "b");
      reply = async (url) => image("", { status: 404 }, url);
      await fetchError(cached(dir)(PHOTO));
      await assert.rejects(readFile(fileOf(dir, PHOTO)));
      reply = async (url) => image("JPEGDATA", {}, url);
      assert.equal((await cached(dir)(PHOTO)).toString(), "JPEGDATA");
      assert.equal(requests.length, 2);
    });

    it("file cache rỗng thì tải lại", async () => {
      const dir = path.join(root, "c");
      await cached(dir)(PHOTO);
      await writeFile(fileOf(dir, PHOTO), "");
      assert.equal((await cached(dir)(PHOTO)).toString(), "JPEGDATA");
      assert.equal(requests.length, 2);
    });

    it("cache vẫn kiểm host trước khi tải", async () => {
      const dir = path.join(root, "d");
      const error = await fetchError(cached(dir)("https://evil.example.com/a.jpg"));
      assert.equal(error.permanent, true);
      assert.equal(requests.length, 0);
    });
  });
});
