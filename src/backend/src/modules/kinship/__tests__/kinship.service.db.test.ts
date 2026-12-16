import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { KINSHIP_RULES_PER_USER, kinshipPreset } from "@family-tree/shared-types/kinship";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { KinshipService } from "../kinship.service.js";

const codeOf = (error: unknown) =>
  (error as { getResponse(): { code?: string } }).getResponse().code;

describe("KinshipService", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let kinship: KinshipService;
  const users: string[] = [];

  const newUser = async (key: string) => {
    const id = await fx.user(key);
    users.push(id);
    return id;
  };

  const ruleId = async (userId: string, name: string) =>
    (await fx.prisma.kinshipRule.findFirstOrThrow({ where: { userId, name } })).id;

  before(async () => {
    fx = await createDbFixture();
    kinship = new KinshipService(fx.prisma);
  });

  after(async () => {
    if (!fx) return;
    await fx.prisma.user.updateMany({
      where: { id: { in: users } },
      data: { activeKinshipRuleId: null, kinshipPreset: "BO_ME" },
    });
    await fx.prisma.kinshipRule.deleteMany({ where: { userId: { in: users } } });
    await fx.cleanup();
  });

  it(`mỗi tài khoản lưu tối đa ${KINSHIP_RULES_PER_USER} bộ, bộ tiếp theo bị từ chối`, async () => {
    const userId = await newUser("limit");
    for (let index = 1; index <= KINSHIP_RULES_PER_USER; index++)
      await kinship.createRule(userId, { name: `Bộ ${index}`, overrides: { FATHER: `ba ${index}` } });
    const settings = await kinship.settings(userId);
    assert.equal(settings.rules.length, KINSHIP_RULES_PER_USER);
    assert.equal(settings.maxRules, KINSHIP_RULES_PER_USER);
    await assert.rejects(
      kinship.createRule(userId, { name: "Bộ thừa", overrides: {} }),
      (error) => codeOf(error) === "KINSHIP_RULE_LIMIT",
    );
    assert.equal(await fx.prisma.kinshipRule.count({ where: { userId } }), KINSHIP_RULES_PER_USER);
  });

  it("tạo bộ làm sạch tên, bỏ từ gọi trùng mặc định và từ chối dữ liệu sai", async () => {
    const userId = await newUser("create");
    const created = await kinship.createRule(userId, {
      name: "  Nhà \u200b nội ",
      overrides: { FATHER: " ba ", MOTHER: "mẹ", SON: null },
    });
    assert.deepEqual(
      created.rules.map((rule) => [rule.name, rule.overrides]),
      [["Nhà nội", { FATHER: "ba" }]],
    );
    assert.deepEqual(created.active, { type: "preset", id: "BO_ME" });
    await assert.rejects(
      kinship.createRule(userId, { name: "   ", overrides: {} }),
      (error) => codeOf(error) === "KINSHIP_RULE_NAME_INVALID",
    );
    await assert.rejects(
      kinship.createRule(userId, { name: "Sai", overrides: { UNCLE: "chú" } }),
      (error) => codeOf(error) === "KINSHIP_TERMS_INVALID",
    );
    assert.equal(await fx.prisma.kinshipRule.count({ where: { userId } }), 1);
  });

  it("không đọc, sửa, xóa hay chọn được bộ của người khác", async () => {
    const owner = await newUser("rule-owner");
    const intruder = await newUser("intruder");
    await kinship.createRule(owner, { name: "Của chủ", overrides: { FATHER: "thầy" } });
    const id = await ruleId(owner, "Của chủ");

    assert.deepEqual((await kinship.settings(intruder)).rules, []);
    await assert.rejects(
      kinship.updateRule(intruder, id, { name: "Chiếm" }),
      (error) => codeOf(error) === "KINSHIP_RULE_NOT_FOUND",
    );
    await assert.rejects(
      kinship.deleteRule(intruder, id),
      (error) => codeOf(error) === "KINSHIP_RULE_NOT_FOUND",
    );
    await assert.rejects(
      kinship.choose(intruder, { type: "rule", id }),
      (error) => codeOf(error) === "KINSHIP_RULE_NOT_FOUND",
    );

    const row = await fx.prisma.kinshipRule.findUniqueOrThrow({ where: { id } });
    assert.equal(row.name, "Của chủ");
    assert.equal(row.userId, owner);
    const intruderRow = await fx.prisma.user.findUniqueOrThrow({ where: { id: intruder } });
    assert.equal(intruderRow.activeKinshipRuleId, null);
  });

  it("chủ bộ sửa được tên và từ gọi của bộ mình", async () => {
    const userId = await newUser("update");
    await kinship.createRule(userId, { name: "Cũ", overrides: { FATHER: "ba" } });
    const id = await ruleId(userId, "Cũ");
    const updated = await kinship.updateRule(userId, id, { name: "Mới", overrides: { MOTHER: "má" } });
    assert.deepEqual(
      updated.rules.map((rule) => [rule.id, rule.name, rule.overrides]),
      [[id, "Mới", { MOTHER: "má" }]],
    );
    const renamed = await kinship.updateRule(userId, id, { name: "Mới hơn" });
    assert.deepEqual(renamed.rules[0]!.overrides, { MOTHER: "má" });
  });

  it("xóa bộ đang dùng thì quay về bộ Bố / mẹ", async () => {
    const userId = await newUser("delete-active");
    await kinship.createRule(userId, { name: "Đang dùng", overrides: { FATHER: "ba" } });
    const id = await ruleId(userId, "Đang dùng");
    await kinship.choose(userId, { type: "preset", id: "BA_MA" });
    const chosen = await kinship.choose(userId, { type: "rule", id });
    assert.deepEqual(chosen.active, { type: "rule", id });
    assert.deepEqual(chosen.overrides, { FATHER: "ba" });

    const result = await kinship.deleteRule(userId, id);
    assert.deepEqual(result.rules, []);
    assert.deepEqual(result.active, { type: "preset", id: "BO_ME" });
    assert.deepEqual(result.overrides, {});
    const row = await fx.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    assert.equal(row.activeKinshipRuleId, null);
    assert.equal(row.kinshipPreset, "BO_ME");
  });

  it("xóa bộ không dùng thì giữ nguyên lựa chọn hiện tại", async () => {
    const userId = await newUser("delete-idle");
    await kinship.createRule(userId, { name: "Không dùng", overrides: { FATHER: "ba" } });
    const id = await ruleId(userId, "Không dùng");
    await kinship.choose(userId, { type: "preset", id: "BA_MA" });
    const result = await kinship.deleteRule(userId, id);
    assert.deepEqual(result.active, { type: "preset", id: "BA_MA" });
    assert.deepEqual(result.overrides, { ...kinshipPreset("BA_MA").overrides });
  });

  it("chọn bộ có sẵn không tồn tại thì bị từ chối và không đổi lựa chọn", async () => {
    const userId = await newUser("invalid-preset");
    await kinship.choose(userId, { type: "preset", id: "BA_MA" });
    await assert.rejects(
      kinship.choose(userId, { type: "preset", id: "KHONG_CO" }),
      (error) => codeOf(error) === "KINSHIP_PRESET_INVALID",
    );
    const row = await fx.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    assert.equal(row.kinshipPreset, "BA_MA");
  });

  it("overridesFor: chưa đăng nhập hoặc tài khoản không tồn tại thì dùng mặc định", async () => {
    const defaults = { ...kinshipPreset("BO_ME").overrides };
    assert.deepEqual(await kinship.overridesFor(null), defaults);
    assert.deepEqual(await kinship.overridesFor(undefined), defaults);
    assert.deepEqual(await kinship.overridesFor(`${fx.treeId}-khong-co`), defaults);
  });

  it("overridesFor: trả từ gọi của bộ đang dùng, hoặc của bộ có sẵn đã chọn", async () => {
    const userId = await newUser("overrides");
    assert.deepEqual(await kinship.overridesFor(userId), {});
    await kinship.choose(userId, { type: "preset", id: "BA_MA" });
    assert.deepEqual(await kinship.overridesFor(userId), { ...kinshipPreset("BA_MA").overrides });
    await kinship.createRule(userId, {
      name: "Riêng",
      overrides: { FATHER: "thầy", MOTHER: "u", FATHER_YOUNGER_BROTHER: "chú" },
    });
    await kinship.choose(userId, { type: "rule", id: await ruleId(userId, "Riêng") });
    assert.deepEqual(await kinship.overridesFor(userId), { FATHER: "thầy", MOTHER: "u" });
  });
});
