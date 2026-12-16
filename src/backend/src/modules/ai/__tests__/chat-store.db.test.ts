import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { ChatStore } from "../chat-store.js";

describe("ChatStore: đếm lượt hỏi mỗi ngày trong DB", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let store: ChatStore;
  let userId: string;

  before(async () => {
    fx = await createDbFixture();
    store = new ChatStore(fx.prisma);
    userId = await fx.user("chat");
  });

  after(async () => {
    await fx.prisma.chatUsage.deleteMany({ where: { userId } });
    await fx.cleanup();
  });

  it("nhiều lượt cộng cùng lúc cho cùng người, cùng ngày thì đếm đủ từng lượt", async () => {
    const day = "2026-11-29";
    const n = 12;
    const results = await Promise.all(
      Array.from({ length: n }, () => store.incrementUsage(userId, day, null)),
    );
    assert.deepEqual(
      results.map((r) => r.questions).sort((a, b) => a - b),
      Array.from({ length: n }, (_, i) => i + 1),
    );
    assert.deepEqual(await store.usage(userId, day), { questions: n, images: 0, files: 0 });
  });

  it("lượt ảnh chỉ cộng cột ảnh, lượt tệp chỉ cộng cột tệp", async () => {
    const day = "2026-11-30";
    assert.deepEqual(await store.incrementUsage(userId, day, "image"), { questions: 1, images: 1, files: 0 });
    assert.deepEqual(await store.incrementUsage(userId, day, "file"), { questions: 2, images: 1, files: 1 });
    assert.deepEqual(await store.incrementUsage(userId, day, null), { questions: 3, images: 1, files: 1 });
    await Promise.all([
      store.incrementUsage(userId, day, "image"),
      store.incrementUsage(userId, day, "image"),
      store.incrementUsage(userId, day, "file"),
    ]);
    assert.deepEqual(await store.usage(userId, day), { questions: 6, images: 3, files: 2 });
  });

  it("trả lại lượt thì trừ đúng cột đã cộng", async () => {
    const day = "2026-12-01";
    await store.incrementUsage(userId, day, null);
    await store.incrementUsage(userId, day, "image");
    await store.incrementUsage(userId, day, "file");
    await store.decrementUsage(userId, day, "image");
    assert.deepEqual(await store.usage(userId, day), { questions: 2, images: 0, files: 1 });
    await store.decrementUsage(userId, day, "file");
    assert.deepEqual(await store.usage(userId, day), { questions: 1, images: 0, files: 0 });
    await store.decrementUsage(userId, day, null);
    assert.deepEqual(await store.usage(userId, day), { questions: 0, images: 0, files: 0 });
  });

  it("ngày chưa hỏi câu nào thì đếm là 0", async () => {
    assert.deepEqual(await store.usage(userId, "2020-01-01"), { questions: 0, images: 0, files: 0 });
  });
});
