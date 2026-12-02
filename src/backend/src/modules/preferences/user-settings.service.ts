import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  normalizeUserSettings,
  validateUserSettings,
  type UserSettings,
} from "@family-tree/shared-types/settings";
import { PrismaService } from "../database/prisma.service.js";

/** Cài đặt chung của từng tài khoản (theme), lưu trong User.settings. */
@Injectable()
export class UserSettingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<UserSettings> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { settings: true },
    });
    if (!user)
      throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Không tìm thấy tài khoản" });
    return normalizeUserSettings(user.settings);
  }

  async update(userId: string, input: unknown): Promise<UserSettings> {
    const result = validateUserSettings(input);
    if (!result.ok)
      throw new BadRequestException({ code: "USER_SETTINGS_INVALID", message: result.error });
    const updated = await this.prisma.user.updateMany({
      where: { id: userId },
      data: { settings: { ...result.value } },
    });
    if (!updated.count)
      throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Không tìm thấy tài khoản" });
    return result.value;
  }
}
