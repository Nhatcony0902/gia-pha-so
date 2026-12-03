import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  KinshipChoice,
  KinshipRuleView,
  KinshipSettingsResponse,
} from "@family-tree/shared-types";
import {
  DEFAULT_KINSHIP_PRESET,
  KINSHIP_RULES_PER_USER,
  cleanKinshipRuleName,
  isKinshipKey,
  isKinshipPresetId,
  kinshipPreset,
  validateKinshipOverrides,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { PrismaService } from "../database/prisma.service.js";
import type {
  KinshipChoiceDto,
  KinshipRuleCreateDto,
  KinshipRuleUpdateDto,
} from "./kinship.dto.js";

const ruleNotFound = () =>
  new NotFoundException({
    code: "KINSHIP_RULE_NOT_FOUND",
    message: "Không tìm thấy bộ xưng hô",
  });

/** Bảng từ đã lưu. Dữ liệu cũ có khóa không còn dùng thì bỏ qua khóa đó, không làm hỏng cả bộ. */
function storedOverrides(value: Prisma.JsonValue): KinshipOverrides {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const known = Object.fromEntries(Object.entries(value).filter(([key]) => isKinshipKey(key)));
  const result = validateKinshipOverrides(known);
  return result.ok ? result.value : {};
}

/** Bộ xưng hô của từng tài khoản: chọn bộ có sẵn hoặc tự tạo (tối đa 10 bộ). */
@Injectable()
export class KinshipService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private view(rule: {
    id: string;
    name: string;
    overrides: Prisma.JsonValue;
    createdAt: Date;
    updatedAt: Date;
  }): KinshipRuleView {
    return {
      id: rule.id,
      name: rule.name,
      overrides: storedOverrides(rule.overrides),
      createdAt: rule.createdAt.toISOString(),
      updatedAt: rule.updatedAt.toISOString(),
    };
  }

  async settings(userId: string): Promise<KinshipSettingsResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        kinshipPreset: true,
        activeKinshipRuleId: true,
        kinshipRules: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!user)
      throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Không tìm thấy tài khoản" });
    const rules = user.kinshipRules.map((rule) => this.view(rule));
    const activeRule = rules.find((rule) => rule.id === user.activeKinshipRuleId);
    const preset = isKinshipPresetId(user.kinshipPreset)
      ? user.kinshipPreset
      : DEFAULT_KINSHIP_PRESET;
    const active: KinshipChoice = activeRule
      ? { type: "rule", id: activeRule.id }
      : { type: "preset", id: preset };
    return {
      rules,
      active,
      overrides: activeRule ? activeRule.overrides : { ...kinshipPreset(preset).overrides },
      maxRules: KINSHIP_RULES_PER_USER,
    };
  }

  /** Bảng từ đang dùng, cho chatbot và cuốn gia phả. Không có tài khoản thì dùng bộ mặc định. */
  async overridesFor(userId: string | null | undefined): Promise<KinshipOverrides> {
    if (!userId) return { ...kinshipPreset(DEFAULT_KINSHIP_PRESET).overrides };
    try {
      return (await this.settings(userId)).overrides;
    } catch (error) {
      if (error instanceof NotFoundException)
        return { ...kinshipPreset(DEFAULT_KINSHIP_PRESET).overrides };
      throw error;
    }
  }

  private name(input: unknown) {
    const name = cleanKinshipRuleName(input);
    if (!name)
      throw new BadRequestException({
        code: "KINSHIP_RULE_NAME_INVALID",
        message: "Tên bộ xưng hô phải có từ 1 đến 60 ký tự",
      });
    return name;
  }

  private overrides(input: unknown) {
    const result = validateKinshipOverrides(input);
    if (!result.ok)
      throw new BadRequestException({ code: "KINSHIP_TERMS_INVALID", message: result.error });
    return result.value;
  }

  async createRule(userId: string, body: KinshipRuleCreateDto) {
    const name = this.name(body.name);
    const overrides = this.overrides(body.overrides);
    const count = await this.prisma.kinshipRule.count({ where: { userId } });
    if (count >= KINSHIP_RULES_PER_USER)
      throw new ConflictException({
        code: "KINSHIP_RULE_LIMIT",
        message: `Mỗi tài khoản lưu được tối đa ${KINSHIP_RULES_PER_USER} bộ xưng hô`,
      });
    await this.prisma.kinshipRule.create({ data: { userId, name, overrides } });
    return this.settings(userId);
  }

  async updateRule(userId: string, ruleId: string, body: KinshipRuleUpdateDto) {
    const rule = await this.prisma.kinshipRule.findFirst({
      where: { id: ruleId, userId },
      select: { id: true },
    });
    if (!rule) throw ruleNotFound();
    await this.prisma.kinshipRule.update({
      where: { id: rule.id },
      data: {
        ...(body.name !== undefined ? { name: this.name(body.name) } : {}),
        ...(body.overrides !== undefined ? { overrides: this.overrides(body.overrides) } : {}),
      },
    });
    return this.settings(userId);
  }

  /** Xóa bộ đang dùng thì quay về bộ có sẵn mặc định. */
  async deleteRule(userId: string, ruleId: string) {
    const rule = await this.prisma.kinshipRule.findFirst({
      where: { id: ruleId, userId },
      select: { id: true },
    });
    if (!rule) throw ruleNotFound();
    await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { id: userId, activeKinshipRuleId: rule.id },
        data: { activeKinshipRuleId: null, kinshipPreset: DEFAULT_KINSHIP_PRESET },
      }),
      this.prisma.kinshipRule.delete({ where: { id: rule.id } }),
    ]);
    return this.settings(userId);
  }

  async choose(userId: string, body: KinshipChoiceDto) {
    if (body.type === "preset") {
      if (!isKinshipPresetId(body.id))
        throw new BadRequestException({
          code: "KINSHIP_PRESET_INVALID",
          message: "Không có bộ xưng hô này",
        });
      await this.prisma.user.update({
        where: { id: userId },
        data: { kinshipPreset: body.id, activeKinshipRuleId: null },
      });
    } else {
      const rule = await this.prisma.kinshipRule.findFirst({
        where: { id: body.id, userId },
        select: { id: true },
      });
      if (!rule) throw ruleNotFound();
      await this.prisma.user.update({
        where: { id: userId },
        data: { activeKinshipRuleId: rule.id },
      });
    }
    return this.settings(userId);
  }
}
