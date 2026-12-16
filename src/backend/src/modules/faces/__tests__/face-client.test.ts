import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  FaceServiceError,
  HttpFaceDetector,
  faceServiceUrl,
  parseDetectResult,
} from "../face-client.js";
import { FACE_DIMENSIONS } from "../face-store.js";

const embedding = () => Array.from({ length: FACE_DIMENSIONS }, (_, index) => (index % 7) / 100);

const face = (overrides: Record<string, unknown> = {}) => ({
  bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
  score: 0.9,
  embedding: embedding(),
  ...overrides,
});

const body = (overrides: Record<string, unknown> = {}) => ({
  model: "buffalo_l",
  width: 640,
  height: 480,
  faces: [face()],
  ...overrides,
});

const rejects = (value: unknown, message: string) => {
  assert.throws(
    () => parseDetectResult(value),
    (error: unknown) =>
      error instanceof FaceServiceError && error.message === message && error.permanent === false,
  );
};

const BAD_BODY = "face-service trả dữ liệu không hợp lệ";
const BAD_BOX = "face-service trả khung mặt không hợp lệ";
const BAD_SCORE = "face-service trả điểm không hợp lệ";
const BAD_EMBEDDING = "face-service trả embedding không hợp lệ";

describe("parseDetectResult", () => {
  it("nhận kết quả hợp lệ, chỉ giữ x/y/w/h của khung mặt", () => {
    const parsed = parseDetectResult(
      body({ faces: [face({ bbox: { x: 0, y: 1, w: 1, h: 0, extra: 5 }, score: 1, extra: true })] }),
    );
    assert.equal(parsed.model, "buffalo_l");
    assert.equal(parsed.width, 640);
    assert.equal(parsed.height, 480);
    assert.equal(parsed.faces.length, 1);
    assert.deepEqual(parsed.faces[0]!.bbox, { x: 0, y: 1, w: 1, h: 0 });
    assert.equal(parsed.faces[0]!.score, 1);
    assert.equal(parsed.faces[0]!.embedding.length, FACE_DIMENSIONS);
    assert.deepEqual(Object.keys(parsed.faces[0]!).sort(), ["bbox", "embedding", "score"]);
  });

  it("ảnh không có mặt: faces rỗng", () => {
    assert.deepEqual(parseDetectResult(body({ faces: [] })).faces, []);
  });

  it("khung mặt chỉ kiểm từng giá trị trong [0, 1], không kiểm x + w", () => {
    const parsed = parseDetectResult(body({ faces: [face({ bbox: { x: 0.9, y: 0.9, w: 0.5, h: 0.5 } })] }));
    assert.deepEqual(parsed.faces[0]!.bbox, { x: 0.9, y: 0.9, w: 0.5, h: 0.5 });
  });

  it("từ chối thân phản hồi sai kiểu", () => {
    for (const value of [null, undefined, "text", 42, []]) rejects(value, BAD_BODY);
  });

  it("từ chối model rỗng hoặc không phải chuỗi", () => {
    rejects(body({ model: "" }), BAD_BODY);
    rejects(body({ model: 1 }), BAD_BODY);
    rejects(body({ model: undefined }), BAD_BODY);
  });

  it("width/height phải là số nguyên dương", () => {
    for (const value of [0, -1, 1.5, "640", null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      rejects(body({ width: value }), BAD_BODY);
      rejects(body({ height: value }), BAD_BODY);
    }
    assert.equal(parseDetectResult(body({ width: 1, height: 1 })).width, 1);
  });

  it("faces phải là mảng", () => {
    rejects(body({ faces: undefined }), BAD_BODY);
    rejects(body({ faces: {} }), BAD_BODY);
  });

  it("từ chối khung mặt ngoài [0, 1], thiếu hoặc sai kiểu", () => {
    for (const key of ["x", "y", "w", "h"])
      for (const value of [-0.0001, 1.0001, Number.NaN, "0.5", null, undefined]) {
        const bbox: Record<string, unknown> = { x: 0.1, y: 0.2, w: 0.3, h: 0.4, [key]: value };
        rejects(body({ faces: [face({ bbox })] }), BAD_BOX);
      }
    rejects(body({ faces: [face({ bbox: undefined })] }), BAD_BOX);
    rejects(body({ faces: [null] }), BAD_BOX);
  });

  it("điểm phải trong [0, 1]", () => {
    for (const value of [-0.1, 1.01, Number.NaN, "0.9", undefined])
      rejects(body({ faces: [face({ score: value })] }), BAD_SCORE);
    assert.equal(parseDetectResult(body({ faces: [face({ score: 0 })] })).faces[0]!.score, 0);
  });

  it(`embedding phải đúng ${FACE_DIMENSIONS} số hữu hạn`, () => {
    rejects(body({ faces: [face({ embedding: embedding().slice(1) })] }), BAD_EMBEDDING);
    rejects(body({ faces: [face({ embedding: [...embedding(), 0] })] }), BAD_EMBEDDING);
    rejects(body({ faces: [face({ embedding: undefined })] }), BAD_EMBEDDING);
    rejects(body({ faces: [face({ embedding: "1,2,3" })] }), BAD_EMBEDDING);
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, "0.1", null]) {
      const values: unknown[] = embedding();
      values[100] = bad;
      rejects(body({ faces: [face({ embedding: values })] }), BAD_EMBEDDING);
    }
  });

  it("một mặt hỏng làm hỏng cả kết quả", () => {
    rejects(body({ faces: [face(), face({ score: 2 })] }), BAD_SCORE);
  });
});

describe("faceServiceUrl", () => {
  it("đọc FACE_SERVICE_URL, bỏ khoảng trắng, rỗng thì null", () => {
    assert.equal(faceServiceUrl({ FACE_SERVICE_URL: " http://face:8000 " }), "http://face:8000");
    assert.equal(faceServiceUrl({ FACE_SERVICE_URL: "   " }), null);
    assert.equal(faceServiceUrl({}), null);
  });
});

describe("HttpFaceDetector", () => {
  const originalFetch = globalThis.fetch;
  let requests: Array<{ url: string; init: RequestInit }>;
  let reply: () => Promise<Response>;

  beforeEach(() => {
    requests = [];
    reply = async () => new Response(JSON.stringify(body()), { status: 200 });
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(input), init: init ?? {} });
      return reply();
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const detectError = async (detector: HttpFaceDetector) => {
    try {
      await detector.detect(Buffer.from("img"));
    } catch (error) {
      assert.ok(error instanceof FaceServiceError);
      return error;
    }
    assert.fail("detect phải ném lỗi");
  };

  it("POST ảnh dạng octet-stream tới /detect và trả kết quả đã kiểm", async () => {
    const detector = new HttpFaceDetector("http://face:8000");
    const result = await detector.detect(Buffer.from([1, 2, 3]));
    assert.equal(result.faces.length, 1);
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.url, "http://face:8000/detect");
    assert.equal(requests[0]!.init.method, "POST");
    assert.deepEqual(requests[0]!.init.headers, { "content-type": "application/octet-stream" });
    assert.deepEqual([...(requests[0]!.init.body as Uint8Array)], [1, 2, 3]);
    assert.ok(requests[0]!.init.signal instanceof AbortSignal);
  });

  it("đường dẫn trong base URL bị bỏ vì /detect là đường dẫn tuyệt đối", async () => {
    await new HttpFaceDetector("http://face:8000/api/").detect(Buffer.from("x"));
    assert.equal(requests[0]!.url, "http://face:8000/detect");
  });

  it("400 là lỗi vĩnh viễn, dùng message của face-service", async () => {
    reply = async () =>
      new Response(JSON.stringify({ code: "INVALID_IMAGE", message: "Không đọc được ảnh" }), { status: 400 });
    const error = await detectError(new HttpFaceDetector("http://face:8000"));
    assert.equal(error.permanent, true);
    assert.equal(error.message, "Không đọc được ảnh");
  });

  it("413 không có JSON vẫn là lỗi vĩnh viễn với message mặc định", async () => {
    reply = async () => new Response("too large", { status: 413 });
    const error = await detectError(new HttpFaceDetector("http://face:8000"));
    assert.equal(error.permanent, true);
    assert.equal(error.message, "face-service từ chối ảnh (413)");
  });

  it("5xx và 429 là lỗi tạm thời", async () => {
    for (const status of [500, 502, 503, 429]) {
      reply = async () => new Response(JSON.stringify({ message: "bận" }), { status });
      const error = await detectError(new HttpFaceDetector("http://face:8000"));
      assert.equal(error.permanent, false, String(status));
      assert.equal(error.message, `face-service lỗi ${status}`);
    }
  });

  it("lỗi mạng là lỗi tạm thời", async () => {
    reply = async () => {
      throw new TypeError("fetch failed");
    };
    const error = await detectError(new HttpFaceDetector("http://face:8000"));
    assert.equal(error.permanent, false);
    assert.equal(error.message, "Không gọi được face-service: fetch failed");
  });

  it("200 nhưng dữ liệu sai là lỗi tạm thời", async () => {
    reply = async () => new Response(JSON.stringify(body({ width: 0 })), { status: 200 });
    const error = await detectError(new HttpFaceDetector("http://face:8000"));
    assert.equal(error.permanent, false);
    assert.equal(error.message, BAD_BODY);
  });
});
