import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { TreeRuleSettingsResponse } from "@family-tree/shared-types";
import {
  checkTree,
  normalizeRuleSettings,
  ruleLevel,
  ruleParams,
  ruleSettingsError,
  tightenedEnforcedRules,
  CONFIGURABLE_RULES,
  type RuleSettings,
} from "@family-tree/shared-types/rules";
import { audit } from "../access/audit.js";
import { PrismaService } from "../database/prisma.service.js";
import { loadRuleTree } from "./rule-guard.js";

/** Số vi phạm tối đa gửi về khi từ chối chuyển sang Áp dụng (đủ để người dùng biết cần sửa gì). */
const MAX_REPORTED = 50;

/**
 * Cài đặt quy tắc của một gia phả. Mọi thành viên xem được; chỉ trưởng họ đổi được. Chuyển một
 * quy tắc sang Áp dụng (hoặc đổi tham số của quy tắc đang Áp dụng) khi cây còn dữ liệu vi phạm thì bị
 * từ chối, kèm danh sách vi phạm để sửa gia phả trước.
 */
@Injectable()
export class TreeRulesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async tree(treeId: string, userId: string) {
    const tree = await this.prisma.familyTree.findFirst({
      where: { id: treeId, memberships: { some: { userId } } },
      select: {
        name: true,
        ruleSettings: true,
        ruleSettingsUpdatedAt: true,
        memberships: { where: { userId }, select: { role: true } },
      },
    });
    if (!tree)
      throw new NotFoundException({ code: "TREE_NOT_FOUND", message: "Không tìm thấy gia phả" });
    return tree;
  }

  private view(tree: Awaited<ReturnType<TreeRulesService["tree"]>>): TreeRuleSettingsResponse {
    return {
      treeName: tree.name,
      canEdit: tree.memberships[0]?.role === "OWNER",
      settings: normalizeRuleSettings(tree.ruleSettings),
      updatedAt: tree.ruleSettingsUpdatedAt?.toISOString() ?? null,
    };
  }

  async get(treeId: string, userId: string) {
    return this.view(await this.tree(treeId, userId));
  }

  async update(treeId: string, userId: string, body: unknown) {
    const current = await this.tree(treeId, userId);
    if (current.memberships[0]?.role !== "OWNER")
      throw new ForbiddenException({
        code: "TREE_OWNER_REQUIRED",
        message: "Chỉ trưởng họ được đổi cài đặt quy tắc",
      });
    const error = ruleSettingsError(body);
    if (error) throw new BadRequestException({ code: "INVALID_RULE_SETTINGS", message: error });
    const before = normalizeRuleSettings(current.ruleSettings);
    const after = normalizeRuleSettings(body);
    await this.prisma.$transaction(async (tx) => {
      const tightened = tightenedEnforcedRules(before, after);
      if (tightened.length) {
        const violations = checkTree(await loadRuleTree(tx, treeId), after, { only: tightened });
        if (violations.length)
          throw new ConflictException({
            code: "RULE_SETTINGS_CONFLICT",
            message:
              "Gia phả đang có dữ liệu vi phạm nên chưa chuyển sang Áp dụng được. Hãy sửa gia phả trước rồi thử lại.",
            violations: violations.slice(0, MAX_REPORTED).map((violation) => ({
              rule: violation.rule,
              level: "ENFORCE" as const,
              message: violation.message,
              personIds: violation.personIds,
            })),
          });
      }
      await tx.familyTree.update({
        where: { id: treeId },
        data: {
          ruleSettings:
            Object.keys(after.levels).length || Object.keys(after.params).length
              ? (after as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          ruleSettingsUpdatedAt: new Date(),
        },
      });
    });
    const changes = describeChanges(before, after);
    if (changes.length)
      await audit(this.prisma, {
        treeId,
        actorId: userId,
        action: "TREE_RULES_CHANGED",
        entityType: "TREE",
        entityId: treeId,
        details: { changes },
      });
    return this.get(treeId, userId);
  }
}

/** Các thay đổi để ghi nhật ký: mức của từng quy tắc và giá trị tham số (trước, sau). */
function describeChanges(before: RuleSettings, after: RuleSettings) {
  const changes: Array<{ key: string; from: string | number; to: string | number }> = [];
  for (const code of CONFIGURABLE_RULES) {
    const from = ruleLevel(before, code);
    const to = ruleLevel(after, code);
    if (from !== to) changes.push({ key: code, from, to });
  }
  const oldParams = ruleParams(before);
  const newParams = ruleParams(after);
  for (const key of Object.keys(oldParams) as Array<keyof typeof oldParams>)
    if (oldParams[key] !== newParams[key])
      changes.push({ key, from: oldParams[key], to: newParams[key] });
  return changes;
}
