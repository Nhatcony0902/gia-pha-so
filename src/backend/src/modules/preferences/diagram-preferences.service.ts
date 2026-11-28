import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  normalizeDiagramPreferences,
  validateDiagramPreferences,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import { PrismaService } from "../database/prisma.service.js";

/** Cài đặt sơ đồ gia phả của từng tài khoản, lưu trong User.diagramPreferences. */
@Injectable()
export class DiagramPreferencesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<DiagramPreferences> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { diagramPreferences: true },
    });
    if (!user)
      throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Không tìm thấy tài khoản" });
    return normalizeDiagramPreferences(user.diagramPreferences);
  }

  async update(userId: string, input: unknown): Promise<DiagramPreferences> {
    const result = validateDiagramPreferences(input);
    if (!result.ok)
      throw new BadRequestException({ code: "DIAGRAM_PREFERENCES_INVALID", message: result.error });
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        diagramPreferences: {
          ...result.value,
          colors: { ...result.value.colors },
          customColors: result.value.customColors ? { ...result.value.customColors } : null,
        },
      },
    });
    return result.value;
  }
}
