import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { PrismaService } from "../../database/prisma.service.js";
import { FaceServiceError } from "../face-client.js";
import type { FaceProcessor } from "../face-processor.js";
import {
  FACE_JOB_MAX_ATTEMPTS,
  FACE_JOB_RETRY_DELAYS_MS,
  FaceWorkerService,
} from "../face-worker.service.js";

const LEASE_MS = 5 * 60_000;
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const BASE = Date.UTC(2027, 0, 10, 8, 0, 0);

type Job = {
  id: string;
  assetId: string;
  treeId: string;
  status: "PENDING" | "DONE" | "FAILED";
  attempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  updatedAt: Date;
};

function fakeDb() {
  const jobs: Job[] = [];
  const calls = { findMany: 0, deleteMany: 0 };
  let seq = 0;
  const matches = (job: Job, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => {
      const field = job[key as keyof Job];
      if (value instanceof Date) return field instanceof Date && field.getTime() === value.getTime();
      if (value && typeof value === "object") {
        const ops = value as { lte?: Date; lt?: Date };
        if (ops.lte) return (field as Date) <= ops.lte;
        if (ops.lt) return (field as Date) < ops.lt;
      }
      return field === value;
    });
  const faceJob = {
    findMany: async ({ where, take }: { where: Record<string, unknown>; take: number }) => {
      calls.findMany += 1;
      return jobs
        .filter((job) => matches(job, where))
        .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime())
        .slice(0, take)
        .map((job) => ({ ...job }));
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Partial<Omit<Job, "attempts">> & { attempts?: { increment: number } };
    }) => {
      const found = jobs.filter((job) => matches(job, where));
      for (const job of found) {
        const { attempts, ...rest } = data;
        if (attempts) job.attempts += attempts.increment;
        Object.assign(job, rest);
      }
      return { count: found.length };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      calls.deleteMany += 1;
      const before = jobs.length;
      for (let index = jobs.length - 1; index >= 0; index -= 1)
        if (matches(jobs[index]!, where)) jobs.splice(index, 1);
      return { count: before - jobs.length };
    },
  };
  const add = (data: Partial<Job> = {}) => {
    const job: Job = {
      id: `j${++seq}`,
      assetId: `asset-${seq}`,
      treeId: "tree-1",
      status: "PENDING",
      attempts: 0,
      nextAttemptAt: new Date(BASE),
      lastError: null,
      updatedAt: new Date(BASE),
      ...data,
    };
    jobs.push(job);
    return job;
  };
  return { db: { faceJob }, jobs, calls, add };
}

type Behavior = (assetId: string, treeId: string) => Promise<unknown>;

function fakeProcessor(behavior: Behavior) {
  const calls: Array<[string, string]> = [];
  const processor = {
    processAsset: async (assetId: string, treeId: string) => {
      calls.push([assetId, treeId]);
      return behavior(assetId, treeId);
    },
    rematchTree: async () => 0,
  } as unknown as FaceProcessor;
  return { processor, calls };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let state: ReturnType<typeof fakeDb>;

const worker = (behavior: Behavior) => {
  const service = new FaceWorkerService(state.db as unknown as PrismaService);
  const fake = fakeProcessor(behavior);
  service.useProcessor(fake.processor);
  return { service, calls: fake.calls };
};

beforeEach(() => {
  state = fakeDb();
});

describe("FaceWorkerService.processQueue", () => {
  it("xử lý thành công: job chuyển sang DONE, xóa lỗi cũ", async () => {
    const job = state.add({ lastError: "lỗi cũ" });
    const { service, calls } = worker(async () => ({ result: "processed", faces: 2 }));
    assert.deepEqual(await service.processQueue(new Date(BASE)), { done: 1, failed: 0 });
    assert.deepEqual(calls, [[job.assetId, job.treeId]]);
    assert.equal(job.status, "DONE");
    assert.equal(job.attempts, 1);
    assert.equal(job.lastError, null);
  });

  it("chưa tới nextAttemptAt thì chưa xử lý", async () => {
    state.add({ nextAttemptAt: new Date(BASE + 1_000) });
    const { service, calls } = worker(async () => undefined);
    assert.deepEqual(await service.processQueue(new Date(BASE)), { done: 0, failed: 0 });
    assert.equal(calls.length, 0);
  });

  it("không có processor thì không đụng tới DB", async () => {
    state.add();
    const service = new FaceWorkerService(state.db as unknown as PrismaService);
    service.useProcessor(null);
    assert.deepEqual(await service.processQueue(new Date(BASE)), { done: 0, failed: 0 });
    assert.equal(state.calls.findMany, 0);
    assert.equal(state.jobs[0]!.status, "PENDING");
  });

  it("lỗi tạm thời: hẹn lại đúng FACE_JOB_RETRY_DELAYS_MS từng lần, đủ số lần thì FAILED", async () => {
    const job = state.add();
    const { service, calls } = worker(async () => {
      throw new Error("face-service down");
    });
    let now = BASE;
    for (let attempt = 1; attempt < FACE_JOB_MAX_ATTEMPTS; attempt += 1) {
      assert.deepEqual(await service.processQueue(new Date(now)), { done: 0, failed: 1 });
      assert.equal(job.status, "PENDING");
      assert.equal(job.attempts, attempt);
      assert.equal(job.lastError, "face-service down");
      assert.equal(job.nextAttemptAt.getTime(), now + FACE_JOB_RETRY_DELAYS_MS[attempt - 1]!);
      assert.deepEqual(
        await service.processQueue(new Date(job.nextAttemptAt.getTime() - 1)),
        { done: 0, failed: 0 },
      );
      now = job.nextAttemptAt.getTime();
    }
    assert.deepEqual(await service.processQueue(new Date(now)), { done: 0, failed: 1 });
    assert.equal(job.status, "FAILED");
    assert.equal(job.attempts, FACE_JOB_MAX_ATTEMPTS);
    assert.equal(calls.length, FACE_JOB_MAX_ATTEMPTS);
    assert.deepEqual(await service.processQueue(new Date(now + 30 * DAY_MS)), { done: 0, failed: 0 });
    assert.equal(calls.length, FACE_JOB_MAX_ATTEMPTS);
  });

  it("số lần hẹn lại khớp FACE_JOB_MAX_ATTEMPTS", () => {
    assert.equal(FACE_JOB_RETRY_DELAYS_MS.length, FACE_JOB_MAX_ATTEMPTS - 1);
  });

  it("FaceServiceError permanent: FAILED ngay lần đầu", async () => {
    const job = state.add();
    const { service, calls } = worker(async () => {
      throw new FaceServiceError("Ảnh hỏng", true);
    });
    assert.deepEqual(await service.processQueue(new Date(BASE)), { done: 0, failed: 1 });
    assert.equal(job.status, "FAILED");
    assert.equal(job.attempts, 1);
    assert.equal(job.lastError, "Ảnh hỏng");
    assert.deepEqual(await service.processQueue(new Date(BASE + LEASE_MS + DAY_MS)), { done: 0, failed: 0 });
    assert.equal(calls.length, 1);
  });

  it("FaceServiceError tạm thời vẫn được thử lại", async () => {
    const job = state.add();
    const { service } = worker(async () => {
      throw new FaceServiceError("face-service lỗi 503");
    });
    await service.processQueue(new Date(BASE));
    assert.equal(job.status, "PENDING");
    assert.equal(job.nextAttemptAt.getTime(), BASE + FACE_JOB_RETRY_DELAYS_MS[0]!);
  });

  it("lỗi không phải Error vẫn ghi lastError, cắt còn 1000 ký tự", async () => {
    const job = state.add();
    const { service } = worker(async () => {
      throw "x".repeat(1500);
    });
    await service.processQueue(new Date(BASE));
    assert.equal(job.lastError, "x".repeat(1000));
  });

  it("job đã nhận (lease) không bị worker khác nhận lại trước khi hết LEASE", async () => {
    const job = state.add();
    const gate = deferred();
    const first = worker(() => gate.promise);
    const second = worker(async () => undefined);
    const running = first.service.processQueue(new Date(BASE));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(first.calls.length, 1);
    assert.equal(job.nextAttemptAt.getTime(), BASE + LEASE_MS);
    assert.deepEqual(
      await second.service.processQueue(new Date(BASE + LEASE_MS - 1)),
      { done: 0, failed: 0 },
    );
    assert.equal(second.calls.length, 0);
    assert.deepEqual(await second.service.processQueue(new Date(BASE + LEASE_MS)), { done: 1, failed: 0 });
    assert.equal(second.calls.length, 1);
    assert.equal(job.attempts, 2);
    gate.resolve();
    assert.deepEqual(await running, { done: 1, failed: 0 });
  });

  it("hai worker cùng lúc chỉ một bên nhận được mỗi job", async () => {
    state.add();
    state.add();
    const a = worker(async () => undefined);
    const b = worker(async () => undefined);
    const now = new Date(BASE);
    await Promise.all([a.service.processQueue(now), b.service.processQueue(now)]);
    const assets = [...a.calls, ...b.calls].map(([assetId]) => assetId).sort();
    assert.deepEqual(assets, ["asset-1", "asset-2"]);
    assert.ok(state.jobs.every((job) => job.status === "DONE" && job.attempts === 1));
  });

  it("đang chạy thì lần gọi chồng lên trả 0 ngay, chạy xong gọi lại được", async () => {
    state.add();
    const gate = deferred();
    const { service, calls } = worker(() => gate.promise);
    const running = service.processQueue(new Date(BASE));
    const findManyBefore = state.calls.findMany;
    assert.deepEqual(await service.processQueue(new Date(BASE)), { done: 0, failed: 0 });
    assert.equal(state.calls.findMany, findManyBefore);
    gate.resolve();
    assert.deepEqual(await running, { done: 1, failed: 0 });
    state.add({ nextAttemptAt: new Date(BASE + 1_000) });
    assert.deepEqual(await service.processQueue(new Date(BASE + 1_000)), { done: 1, failed: 0 });
    assert.equal(calls.length, 2);
  });

  it("lỗi DB vẫn nhả cờ running", async () => {
    const { service } = worker(async () => undefined);
    const findMany = state.db.faceJob.findMany;
    state.db.faceJob.findMany = async () => {
      throw new Error("db down");
    };
    assert.deepEqual(await service.processQueue(new Date(BASE)), { done: 0, failed: 0 });
    state.db.faceJob.findMany = findMany;
    state.add();
    assert.deepEqual(await service.processQueue(new Date(BASE)), { done: 1, failed: 0 });
  });

  it("dọn job DONE quá 7 ngày, tối đa một lần mỗi giờ", async () => {
    const old = state.add({ status: "DONE", updatedAt: new Date(BASE - 7 * DAY_MS - 1) });
    const edge = state.add({ status: "DONE", updatedAt: new Date(BASE - 7 * DAY_MS) });
    const failed = state.add({ status: "FAILED", updatedAt: new Date(BASE - 30 * DAY_MS) });
    const { service } = worker(async () => undefined);
    await service.processQueue(new Date(BASE));
    assert.equal(state.calls.deleteMany, 1);
    assert.deepEqual(
      state.jobs.map((job) => job.id).sort(),
      [edge.id, failed.id].sort(),
    );
    assert.ok(!state.jobs.includes(old));

    const later = state.add({ status: "DONE", updatedAt: new Date(BASE - 8 * DAY_MS) });
    await service.processQueue(new Date(BASE + HOUR_MS - 1));
    assert.equal(state.calls.deleteMany, 1);
    assert.ok(state.jobs.includes(later));

    await service.processQueue(new Date(BASE + HOUR_MS));
    assert.equal(state.calls.deleteMany, 2);
    assert.ok(!state.jobs.includes(later));
    assert.ok(!state.jobs.includes(edge));
    assert.ok(state.jobs.includes(failed));
  });
});
