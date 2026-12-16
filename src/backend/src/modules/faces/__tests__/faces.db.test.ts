import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { AssetsService } from "../../archive/assets.service.js";
import type { DetectResult, FaceDetector } from "../face-client.js";
import { DEFAULT_THRESHOLDS } from "../face-matching.js";
import { FaceProcessor } from "../face-processor.js";
import { FaceStore } from "../face-store.js";
import { FaceWorkerService } from "../face-worker.service.js";
import { FacesService } from "../faces.service.js";

function vec(axis: number, noise = 0, noiseAxis = 511) {
  const v = new Array<number>(512).fill(0);
  v[axis] = 1;
  v[noiseAxis] = noise;
  const norm = Math.hypot(1, noise);
  return v.map((x) => x / norm);
}
const WEAK = 2.29;
const face = (embedding: number[], x = 0.1) => ({ bbox: { x, y: 0.1, w: 0.2, h: 0.3 }, score: 0.95, embedding });
const ownerOnly = (error: any) => error.response?.code === "TREE_OWNER_REQUIRED";

class FakeDetector implements FaceDetector {
  readonly faces = new Map<string, ReturnType<typeof face>[]>();
  calls = 0;
  failNext = false;
  async detect(image: Buffer): Promise<DetectResult> {
    this.calls += 1;
    if (this.failNext) {
      this.failNext = false;
      throw new Error("face-service tạm lỗi");
    }
    return { model: "buffalo_l", width: 1000, height: 800, faces: this.faces.get(image.toString()) ?? [] };
  }
}

describe("Nhận diện khuôn mặt (DB)", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let other: DbFixture;
  let detector: FakeDetector;
  let processor: FaceProcessor;
  let worker: FaceWorkerService;
  let faces: FacesService;
  let assets: AssetsService;
  let viewer: string;
  let code = 1000;
  const persons: Record<string, string> = {};
  let urlIndex = 0;

  const addPerson = async (f: DbFixture, name: string) => {
    code += 1;
    const person = await f.prisma.person.create({
      data: { fullName: name, gender: "MALE", familyTrees: { create: { treeId: f.treeId, code } } },
    });
    return person.id;
  };
  const image = async (
    f: DbFixture,
    faceList: ReturnType<typeof face>[],
    extra: { source?: "ARCHIVE" | "PROFILE"; ownerUserId?: string; isVisible?: boolean; isPrivate?: boolean; kind?: "IMAGE" | "DOCUMENT" } = {},
  ) => {
    urlIndex += 1;
    const url = `https://res.cloudinary.com/test/image/upload/face-${f.treeId}-${urlIndex}.jpg`;
    detector.faces.set(url, faceList);
    const profile = extra.source === "PROFILE";
    const asset = await f.prisma.asset.create({
      data: {
        kind: extra.kind ?? "IMAGE",
        source: extra.source ?? "ARCHIVE",
        treeId: profile ? null : f.treeId,
        ownerUserId: profile ? extra.ownerUserId : null,
        uploadedById: f.ownerId,
        url,
        isVisible: extra.isVisible ?? true,
        isPrivate: extra.isPrivate ?? false,
      },
    });
    return asset.id;
  };
  const processed = async (faceList: ReturnType<typeof face>[]) => {
    const id = await image(fx, faceList);
    await processor.processAsset(id, fx.treeId);
    return id;
  };
  const statusOf = async (assetId: string, treeId = fx.treeId) =>
    (
      await fx.prisma.faceDetection.findMany({
        where: { assetId, treeId },
        orderBy: { faceIndex: "asc" },
        select: { status: true, personId: true, suggestedPersonId: true },
      })
    ).map((row) => [row.status, row.personId ?? row.suggestedPersonId]);
  const faceIdsOf = async (assetId: string) =>
    (await fx.prisma.faceDetection.findMany({ where: { assetId }, orderBy: { faceIndex: "asc" } })).map((row) => row.id);
  const confirmFirst = async (assetId: string, personId: string) => {
    const [first] = await faceIdsOf(assetId);
    await faces.assignMany(fx.treeId, fx.ownerId, [first!], personId);
  };

  before(async () => {
    fx = await createDbFixture();
    other = await createDbFixture();
    detector = new FakeDetector();
    processor = new FaceProcessor(fx.prisma, detector, async (url) => Buffer.from(url), DEFAULT_THRESHOLDS);
    worker = new FaceWorkerService(fx.prisma);
    worker.useProcessor(processor);
    assets = new AssetsService(fx.prisma, fx.access, worker);
    faces = new FacesService(fx.prisma, assets, worker);
    persons.a = await addPerson(fx, "An");
    persons.b = await addPerson(fx, "Bình");
    persons.c = await addPerson(fx, "Chi");
    persons.otherA = await addPerson(other, "An khác cây");
    viewer = await fx.member("viewer");
  });

  after(async () => {
    await other?.cleanup();
    await fx?.cleanup();
  });

  describe("nhận diện ảnh", () => {
    it("chưa có mẫu: mọi mặt chưa xác định", async () => {
      const id = await processed([face(vec(0)), face(vec(1), 0.5)]);
      assert.deepEqual(await statusOf(id), [["UNASSIGNED", null], ["UNASSIGNED", null]]);
    });

    it("có mẫu đã xác nhận: rất giống cũng chỉ là gợi ý, không tự gắn", async () => {
      const sample = await processed([face(vec(0))]);
      await confirmFirst(sample, persons.a!);
      const id = await processed([face(vec(0, 0.3, 300)), face(vec(7), 0.5)]);
      assert.deepEqual(await statusOf(id), [["SUGGESTED", persons.a], ["UNASSIGNED", null]]);
      assert.equal(await fx.prisma.faceDetection.count({ where: { assetId: id, personId: { not: null } } }), 0);
    });

    it("dưới ngưỡng gợi ý thì chưa xác định", async () => {
      const id = await processed([face(vec(0, 3, 301))]);
      assert.deepEqual(await statusOf(id), [["UNASSIGNED", null]]);
    });

    it("chỉ mặt đã xác nhận làm mẫu", async () => {
      const store = new FaceStore(fx.prisma);
      const id = await image(fx, []);
      const unassigned = { status: "UNASSIGNED" } as const;
      await store.saveFaces(id, fx.treeId, "buffalo_l", [
        { faceIndex: 0, bbox: face([]).bbox, detScore: 0.95, embedding: vec(0), decision: unassigned },
      ]);
      await store.saveFaces(id, fx.treeId, "other_model", [
        { faceIndex: 1, bbox: face([]).bbox, detScore: 0.95, embedding: vec(0), decision: unassigned },
      ]);
      await fx.prisma.faceDetection.updateMany({
        where: { assetId: id, faceIndex: 0 },
        data: { status: "IGNORED", personId: persons.b },
      });
      await fx.prisma.faceDetection.updateMany({
        where: { assetId: id, faceIndex: 1 },
        data: { status: "CONFIRMED", personId: persons.c },
      });
      assert.equal(await fx.prisma.faceDetection.count({ where: { assetId: id, personId: { not: null } } }), 2);
      const matches = await store.matchConfirmed(fx.treeId, "buffalo_l", vec(0));
      assert.deepEqual(matches.map((m) => m.personId), [persons.a]);
      await fx.prisma.asset.delete({ where: { id } });
    });

    it("không so với mặt của gia phả khác", async () => {
      assert.deepEqual(await new FaceStore(fx.prisma).matchConfirmed(other.treeId, "buffalo_l", vec(0)), []);
      const id = await image(other, [face(vec(0))]);
      const otherProcessor = new FaceProcessor(other.prisma, detector, async (url) => Buffer.from(url), DEFAULT_THRESHOLDS);
      await otherProcessor.processAsset(id, other.treeId);
      assert.deepEqual(await statusOf(id, other.treeId), [["UNASSIGNED", null]]);
    });

    it("xử lý lại cùng ảnh không tạo trùng, không gọi face-service", async () => {
      const id = await processed([face(vec(3))]);
      const calls = detector.calls;
      assert.deepEqual(await processor.processAsset(id, fx.treeId), { result: "exists" });
      assert.equal(detector.calls, calls);
      assert.equal(await fx.prisma.faceDetection.count({ where: { assetId: id } }), 1);
    });

    it("bỏ qua ảnh hồ sơ đang ẩn, ảnh hồ sơ chưa liên kết, ảnh riêng tư và tài liệu", async () => {
      const hidden = await fx.member("hidden");
      await fx.prisma.membership.update({
        where: { treeId_userId: { treeId: fx.treeId, userId: hidden } },
        data: { role: "MEMBER", personId: persons.b },
      });
      const ids = [
        await image(fx, [face(vec(0))], { source: "PROFILE", ownerUserId: hidden, isVisible: false }),
        await image(fx, [face(vec(0))], { source: "PROFILE", ownerUserId: fx.ownerId }),
        await image(fx, [face(vec(0))], { isPrivate: true }),
        await image(fx, [face(vec(0))], { kind: "DOCUMENT" }),
      ];
      for (const id of ids) assert.deepEqual(await processor.processAsset(id, fx.treeId), { result: "skipped" }, id);
      assert.equal(await fx.prisma.faceDetection.count({ where: { assetId: { in: ids } } }), 0);
    });

    it("ảnh hồ sơ công khai của tài khoản đã liên kết được nhận diện; ẩn đi thì xóa mặt", async () => {
      const member = await fx.member("linked");
      await fx.prisma.membership.update({
        where: { treeId_userId: { treeId: fx.treeId, userId: member } },
        data: { role: "MEMBER", personId: persons.c },
      });
      const id = await image(fx, [face(vec(5))], { source: "PROFILE", ownerUserId: member });
      const fields = { id, kind: "IMAGE", source: "PROFILE", treeId: null, personId: null, ownerUserId: member, isPrivate: false, isVisible: true };
      assert.equal(await worker.enqueueAsset(fields), 1);
      await worker.processQueue();
      assert.equal(await fx.prisma.faceDetection.count({ where: { assetId: id } }), 1);
      await worker.forgetAsset(id);
      assert.equal(await fx.prisma.faceDetection.count({ where: { assetId: id } }), 0);
    });

    it("hàng đợi: face-service lỗi thì thử lại sau, ảnh vẫn còn", async () => {
      const id = await image(fx, [face(vec(4))]);
      await worker.enqueueAsset({ id, kind: "IMAGE", source: "ARCHIVE", treeId: fx.treeId, personId: null, ownerUserId: null, isPrivate: false, isVisible: true });
      detector.failNext = true;
      assert.equal((await worker.processQueue()).failed, 1);
      const job = await fx.prisma.faceJob.findFirstOrThrow({ where: { assetId: id } });
      assert.equal(job.status, "PENDING");
      assert.ok(job.nextAttemptAt > new Date());
      assert.equal((await worker.processQueue(new Date(Date.now() + 2 * 60_000))).done, 1);
      assert.equal((await fx.prisma.faceJob.findFirstOrThrow({ where: { assetId: id } })).status, "DONE");
      assert.ok(await fx.prisma.asset.findUnique({ where: { id } }));
    });
  });

  describe("xem và duyệt", () => {
    it("thành viên xem được nhóm khuôn mặt nhưng không duyệt được", async () => {
      const review = await faces.review(fx.treeId, viewer);
      assert.equal(review.canManage, false);
      assert.ok(review.groups.length > 0);
      assert.ok(review.people.some((group) => group.person.id === persons.a));
      const ids = review.groups[0]!.faces.map((item) => item.id);
      await assert.rejects(faces.assignMany(fx.treeId, viewer, ids, persons.b!), ownerOnly);
      await assert.rejects(faces.reject(fx.treeId, viewer, ids), ownerOnly);
      await assert.rejects(faces.ignore(fx.treeId, viewer, ids), ownerOnly);
    });

    it("các mặt cùng được gợi ý một người gom thành một nhóm có sẵn tên", async () => {
      const first = await processed([face(vec(0, WEAK, 302))]);
      const second = await processed([face(vec(0, 0.5, 303))]);
      const ids = [...(await faceIdsOf(first)), ...(await faceIdsOf(second))];
      const review = await faces.review(fx.treeId, fx.ownerId);
      assert.equal(review.canManage, true);
      const group = review.groups.find((item) => ids.every((id) => item.faces.some((f) => f.id === id)));
      assert.ok(group, "hai mặt cùng một nhóm");
      assert.equal(group.suggested?.id, persons.a);
      assert.ok(ids.every((id) => review.assets.some((asset) => group.faces.some((f) => f.id === id && f.image.id === asset.id))));
    });

    it("mặt chưa xác định giống nhau gom thành một nhóm không có tên", async () => {
      const first = await processed([face(vec(20))]);
      const second = await processed([face(vec(20, 0.1, 304))]);
      const ids = [...(await faceIdsOf(first)), ...(await faceIdsOf(second))];
      const group = (await faces.review(fx.treeId, fx.ownerId)).groups.find((item) => item.faces.some((f) => f.id === ids[0]));
      assert.ok(group && ids.every((id) => group.faces.some((f) => f.id === id)));
      assert.equal(group.suggested, null);
    });

    it("không xác nhận được cho người ngoài gia phả", async () => {
      const id = await processed([face(vec(21))]);
      await assert.rejects(
        faces.assignMany(fx.treeId, fx.ownerId, await faceIdsOf(id), persons.otherA!),
        (error: any) => error.response?.code === "PERSON_NOT_FOUND",
      );
    });

    it("xác nhận cả nhóm: ảnh đã có người đó thì bỏ qua mặt đó", async () => {
      const group = await processed([face(vec(22)), face(vec(22, 0.1, 305), 0.5)]);
      const lone = await processed([face(vec(22, 0.2, 306))]);
      const ids = [...(await faceIdsOf(group)), ...(await faceIdsOf(lone))];
      assert.deepEqual(await faces.assignMany(fx.treeId, fx.ownerId, ids, persons.b!), { assigned: 2, skipped: 1 });
      assert.deepEqual(await statusOf(group), [["CONFIRMED", persons.b], ["UNASSIGNED", null]]);
      assert.deepEqual(await statusOf(lone), [["CONFIRMED", persons.b]]);
    });

    it("từ chối gợi ý: mặt về chưa xác định và không bị gợi ý lại", async () => {
      const id = await processed([face(vec(0, 0.4, 307))]);
      assert.deepEqual(await statusOf(id), [["SUGGESTED", persons.a]]);
      await faces.reject(fx.treeId, fx.ownerId, await faceIdsOf(id));
      await processor.rematchTree(fx.treeId);
      assert.deepEqual(await statusOf(id), [["UNASSIGNED", null]]);
    });

    it("bỏ qua: nhóm không hiện để duyệt nữa", async () => {
      const id = await processed([face(vec(23))]);
      const ids = await faceIdsOf(id);
      await faces.ignore(fx.treeId, fx.ownerId, ids);
      const review = await faces.review(fx.treeId, fx.ownerId);
      assert.ok(!review.groups.some((group) => group.faces.some((f) => ids.includes(f.id))));
    });

    it("đã xác nhận: ảnh của người đó và mặt trong ảnh chỉ gồm mặt đã xác nhận", async () => {
      const id = await processed([face(vec(0, 0.2, 308)), face(vec(0, WEAK, 309), 0.5), face(vec(30), 0.8)]);
      const [first] = await faceIdsOf(id);
      await faces.assignMany(fx.treeId, fx.ownerId, [first!], persons.c!);
      assert.deepEqual((await faces.assetFaces(fx.treeId, viewer, id)).faces.map((item) => item.person.id), [persons.c]);
      const photos = await faces.personFaces(fx.treeId, viewer, persons.c!);
      assert.ok(photos.photos.some((photo) => photo.asset.id === id));
      assert.equal(photos.canManage, false);
    });

    it("bỏ ảnh khỏi người: chỉ trưởng họ; mặt được nhận diện lại ngay, về Chưa xác định", async () => {
      const person = await addPerson(fx, "Em");
      const sample = await processed([face(vec(24))]);
      const id = await processed([face(vec(24, 0.1, 310))]);
      await confirmFirst(sample, person);
      await confirmFirst(id, person);
      const [faceId] = await faceIdsOf(id);
      await assert.rejects(faces.unassign(fx.treeId, viewer, faceId!), ownerOnly);
      await faces.unassign(fx.treeId, fx.ownerId, faceId!);
      assert.deepEqual(await statusOf(id), [["SUGGESTED", person]]);
      const review = await faces.review(fx.treeId, fx.ownerId);
      assert.ok(review.groups.some((group) => group.faces.some((f) => f.id === faceId)));
      assert.ok(!(await faces.personFaces(fx.treeId, fx.ownerId, person)).photos.some((photo) => photo.faceId === faceId));
      const [sampleFace] = await faceIdsOf(sample);
      await faces.unassign(fx.treeId, fx.ownerId, sampleFace!);
      assert.deepEqual(await statusOf(sample), [["UNASSIGNED", null]]);
    });

    it("so khớp lại: mặt chưa duyệt được gợi ý khi có mẫu mới", async () => {
      const early = await processed([face(vec(40, 0.2, 311))]);
      assert.deepEqual(await statusOf(early), [["UNASSIGNED", null]]);
      const person = await addPerson(fx, "Dung");
      await confirmFirst(await processed([face(vec(40))]), person);
      await processor.rematchTree(fx.treeId);
      assert.deepEqual(await statusOf(early), [["SUGGESTED", person]]);
    });
  });

  describe("chatbot", () => {
    it("ảnh của người được nhận ra chỉ gồm ảnh đã xác nhận và còn xem được", async () => {
      const keep = await processed([face(vec(50))]);
      const drop = await processed([face(vec(50, 0.1, 312))]);
      const person = await addPerson(fx, "Giang");
      await faces.assignMany(fx.treeId, fx.ownerId, [...(await faceIdsOf(keep)), ...(await faceIdsOf(drop))], person);
      const photos = await faces.chatPhotos(fx.treeId, viewer, [person], 50);
      assert.deepEqual(new Set(photos.map((p) => p.assetId)), new Set([keep, drop]));
      assert.ok(photos.every((p) => p.name === "Giang" && p.link.endsWith(`/persons/${person}`)));
      await fx.prisma.asset.delete({ where: { id: drop } });
      const resolved = await faces.resolveChatPhotos(fx.treeId, viewer, [
        { assetId: keep, personId: person },
        { assetId: drop, personId: person },
        { assetId: keep, personId: persons.b! },
      ]);
      assert.deepEqual(resolved.map((p) => p.assetId), [keep]);
    });

    it("nhận diện ảnh hỏi không ghi gì vào DB", async () => {
      const person = await addPerson(fx, "Hà");
      await confirmFirst(await processed([face(vec(70))]), person);
      detector.faces.set("chat-question", [face(vec(70, 0.1, 313)), face(vec(99), 0.6)]);
      const before = await fx.prisma.faceDetection.count();
      const tool = faces.chatTool(fx.treeId, viewer, Buffer.from("chat-question"));
      assert.ok(tool);
      assert.deepEqual(await tool.identify(), [
        { position: "trái", personId: person, confident: true },
        { position: "phải", personId: null, confident: false },
      ]);
      assert.equal(await fx.prisma.faceDetection.count(), before);
    });
  });

  it("xóa ảnh thì xóa mặt; xóa người khỏi gia phả thì xóa mặt của người đó", async () => {
    const id = await processed([face(vec(60))]);
    await fx.prisma.asset.delete({ where: { id } });
    assert.equal(await fx.prisma.faceDetection.count({ where: { assetId: id } }), 0);
    const gone = await addPerson(fx, "Rời đi");
    await confirmFirst(await processed([face(vec(61))]), gone);
    await fx.prisma.familyTreePerson.delete({ where: { treeId_personId: { treeId: fx.treeId, personId: gone } } });
    assert.equal(await fx.prisma.faceDetection.count({ where: { personId: gone } }), 0);
    await fx.prisma.person.delete({ where: { id: gone } });
  });
});
