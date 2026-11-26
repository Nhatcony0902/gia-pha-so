import "reflect-metadata";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import type { PrismaService } from "../database/prisma.service.js";
import { KinshipService } from "./kinship.service.js";

type Rule = {
  id: string;
  userId: string;
  name: string;
  overrides: unknown;
  createdAt: Date;
  updatedAt: Date;
};
type User = { id: string; kinshipPreset: string; activeKinshipRuleId: string | null };

/** Prisma giả trong bộ nhớ, đủ cho các truy vấn KinshipService dùng. */
function setup() {
  const users = new Map<string, User>([
    ["alice", { id: "alice", kinshipPreset: "BO_ME", activeKinshipRuleId: null }],
    ["bob", { id: "bob", kinshipPreset: "BO_ME", activeKinshipRuleId: null }],
  ]);
  const rules: Rule[] = [];
  let seq = 0;
  const prisma = {
    user: {
      async findUnique({ where }: { where: { id: string } }) {
        const user = users.get(where.id);
        if (!user) return null;
        return {
          ...user,
          kinshipRules: rules
            .filter((rule) => rule.userId === user.id)
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
        };
      },
      async update({ where, data }: { where: { id: string }; data: Partial<User> }) {
        Object.assign(users.get(where.id)!, data);
      },
      async updateMany({
        where,
        data,
      }: {
        where: { id: string; activeKinshipRuleId: string };
        data: Partial<User>;
      }) {
        const user = users.get(where.id);
        if (user?.activeKinshipRuleId === where.activeKinshipRuleId) Object.assign(user, data);
      },
    },
    kinshipRule: {
      async count({ where }: { where: { userId: string } }) {
        return rules.filter((rule) => rule.userId === where.userId).length;
      },
      async create({ data }: { data: { userId: string; name: string; overrides: unknown } }) {
        const now = new Date(Date.UTC(2026, 10, 1, 0, 0, seq));
        rules.push({ id: `rule-${++seq}`, ...data, createdAt: now, updatedAt: now });
      },
      async findFirst({ where }: { where: { id: string; userId: string } }) {
        return rules.find((rule) => rule.id === where.id && rule.userId === where.userId) ?? null;
      },
      async update({ where, data }: { where: { id: string }; data: Partial<Rule> }) {
        Object.assign(rules.find((rule) => rule.id === where.id)!, data);
      },
      async delete({ where }: { where: { id: string } }) {
        rules.splice(rules.findIndex((rule) => rule.id === where.id), 1);
      },
    },
    async $transaction(operations: Promise<unknown>[]) {
      return Promise.all(operations);
    },
  };
  return {
    service: new KinshipService(prisma as unknown as PrismaService),
    users,
    rules,
  };
}

const sample = { FATHER: "ba", MOTHER: "má", MOTHER_YOUNGER_BROTHER: "chú" };

describe("KinshipService", () => {
  it("mặc định dùng bộ Bố / mẹ", async () => {
    const { service } = setup();
    const settings = await service.settings("alice");
    assert.deepEqual(settings.active, { type: "preset", id: "BO_ME" });
    assert.deepEqual(settings.overrides, {});
    assert.deepEqual(settings.rules, []);
  });

  it("chọn bộ Ba / má", async () => {
    const { service } = setup();
    const settings = await service.choose("alice", { type: "preset", id: "BA_MA" });
    assert.deepEqual(settings.active, { type: "preset", id: "BA_MA" });
    assert.equal(settings.overrides.FATHER, "ba");
    await assert.rejects(
      service.choose("alice", { type: "preset", id: "NAM_BO" }),
      BadRequestException,
    );
  });

  it("tạo rule mẫu, chọn rule đó thì bảng từ đổi theo", async () => {
    const { service } = setup();
    const created = await service.createRule("alice", { name: " Nhà ngoại ", overrides: sample });
    const rule = created.rules[0]!;
    assert.equal(rule.name, "Nhà ngoại");
    assert.deepEqual(rule.overrides, sample);
    const chosen = await service.choose("alice", { type: "rule", id: rule.id });
    assert.deepEqual(chosen.active, { type: "rule", id: rule.id });
    assert.deepEqual(chosen.overrides, sample);
    assert.deepEqual(await service.overridesFor("alice"), sample);
  });

  it("bảng từ sai bị từ chối", async () => {
    const { service } = setup();
    await assert.rejects(
      service.createRule("alice", { name: "X", overrides: { UNCLE: "chú" } }),
      BadRequestException,
    );
    await assert.rejects(
      service.createRule("alice", { name: "   ", overrides: {} }),
      BadRequestException,
    );
  });

  it("không đọc, sửa, xóa, chọn được rule của người khác", async () => {
    const { service } = setup();
    const ruleId = (await service.createRule("alice", { name: "A", overrides: sample })).rules[0]!.id;
    await assert.rejects(service.updateRule("bob", ruleId, { name: "B" }), NotFoundException);
    await assert.rejects(service.deleteRule("bob", ruleId), NotFoundException);
    await assert.rejects(service.choose("bob", { type: "rule", id: ruleId }), NotFoundException);
    assert.deepEqual((await service.settings("bob")).rules, []);
  });

  it("tối đa 10 rule mỗi tài khoản", async () => {
    const { service } = setup();
    for (let index = 0; index < 10; index++)
      await service.createRule("alice", { name: `Bộ ${index}`, overrides: {} });
    await assert.rejects(
      service.createRule("alice", { name: "Bộ 11", overrides: {} }),
      ConflictException,
    );
  });

  it("xóa rule đang dùng thì quay về bộ mặc định", async () => {
    const { service, users } = setup();
    await service.choose("alice", { type: "preset", id: "BA_MA" });
    const ruleId = (await service.createRule("alice", { name: "A", overrides: sample })).rules[0]!.id;
    await service.choose("alice", { type: "rule", id: ruleId });
    const after = await service.deleteRule("alice", ruleId);
    assert.deepEqual(after.active, { type: "preset", id: "BO_ME" });
    assert.equal(users.get("alice")!.activeKinshipRuleId, null);
  });

  it("dữ liệu cũ có khóa lạ thì bỏ khóa đó", async () => {
    const { service, rules } = setup();
    await service.createRule("alice", { name: "A", overrides: sample });
    rules[0]!.overrides = { ...sample, REMOVED_KEY: "x" };
    assert.deepEqual((await service.settings("alice")).rules[0]!.overrides, sample);
  });

  it("không có tài khoản thì dùng bộ mặc định", async () => {
    const { service } = setup();
    assert.deepEqual(await service.overridesFor(null), {});
    assert.deepEqual(await service.overridesFor("ghost"), {});
  });
});
