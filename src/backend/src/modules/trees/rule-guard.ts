import { BadRequestException, ConflictException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { RuleViolationView } from "@family-tree/shared-types";
import {
  newViolations,
  normalizeRuleSettings,
  type RuleSettings,
  type RuleTree,
} from "@family-tree/shared-types/rules";
import { birthDateOf, deathDateOf } from "../profile/profile-data.js";

/**
 * Kiểm tra quy tắc gia phả quanh một thao tác ghi: chụp cây trước, ghi, chụp cây sau, rồi so
 * sánh. Vi phạm mới ở mức Áp dụng thì báo lỗi `RULE_VIOLATION`; chỉ có cảnh báo mới mà người dùng
 * chưa chấp nhận thì báo `RULE_WARNINGS`. Gọi trong giao dịch nên báo lỗi là hủy luôn phần đã ghi.
 * Dùng dữ liệu đầy đủ (kể cả trường Riêng tư); thông báo chỉ nêu tên, không nêu ngày.
 */

/** Ảnh chụp cây cho bộ kiểm tra quy tắc. */
export async function loadRuleTree(
  db: Prisma.TransactionClient,
  treeId: string,
): Promise<RuleTree> {
  const [memberships, relationships] = await Promise.all([
    db.familyTreePerson.findMany({
      where: { treeId },
      select: {
        code: true,
        person: {
          select: {
            id: true,
            fullName: true,
            gender: true,
            isDeceased: true,
            birthYear: true,
            birthMonth: true,
            birthDay: true,
            deathCalendar: true,
            deathYear: true,
            deathMonth: true,
            deathDay: true,
            deathLeap: true,
          },
        },
      },
    }),
    db.relationship.findMany({
      where: { treeId },
      select: {
        typeCode: true,
        fromPersonId: true,
        toPersonId: true,
        parentKind: true,
        birthOrder: true,
        marriageStatus: true,
      },
    }),
  ]);
  return {
    persons: memberships.map(({ code, person }) => ({
      id: person.id,
      name: `${person.fullName} (#${code})`,
      gender: person.gender,
      isDeceased: person.isDeceased,
      birthDate: birthDateOf(person),
      deathDate: deathDateOf(person),
    })),
    edges: relationships.map((relationship) => ({
      type: relationship.typeCode === "SPOUSE" ? "SPOUSE" : "PARENT_CHILD",
      fromPersonId: relationship.fromPersonId,
      toPersonId: relationship.toPersonId,
      parentKind: relationship.parentKind,
      birthOrder: relationship.birthOrder,
      marriageStatus: relationship.marriageStatus,
    })),
  };
}

/** Cài đặt quy tắc trưởng họ đã lưu cho gia phả (chưa lưu thì dùng mức mặc định). */
export async function ruleSettingsFor(
  db: Prisma.TransactionClient,
  treeId: string,
): Promise<RuleSettings> {
  const tree = await db.familyTree.findUnique({
    where: { id: treeId },
    select: { ruleSettings: true },
  });
  return normalizeRuleSettings(tree?.ruleSettings);
}

/** Các gia phả chứa một trong những người này (hồ sơ có thể ở nhiều gia phả). */
export async function treesOfPersons(db: Prisma.TransactionClient, personIds: string[]) {
  const rows = await db.familyTreePerson.findMany({
    where: { personId: { in: personIds } },
    select: { treeId: true },
  });
  return [...new Set(rows.map((row) => row.treeId))];
}

const view = (violation: RuleViolationView): RuleViolationView => ({
  rule: violation.rule,
  level: violation.level,
  message: violation.message,
  personIds: violation.personIds,
});

/**
 * Chạy `write` trong giao dịch `tx` và kiểm tra quy tắc trên các gia phả `treeIds` (trước và sau).
 * `acceptWarnings`: người dùng đã xem và chọn "Vẫn lưu".
 */
export async function guardRules<T>(
  tx: Prisma.TransactionClient,
  treeIds: string[],
  acceptWarnings: boolean | undefined,
  write: () => Promise<T>,
): Promise<T> {
  const { result, violations } = await collectRuleViolations(tx, treeIds, write);
  assertRuleViolations(violations, acceptWarnings);
  return result;
}

/** Chạy `write` và trả về các vi phạm quy tắc mới do nó tạo ra (không báo lỗi). */
export async function collectRuleViolations<T>(
  tx: Prisma.TransactionClient,
  treeIds: string[],
  write: () => Promise<T>,
): Promise<{ result: T; violations: RuleViolationView[] }> {
  const ids = [...new Set(treeIds)];
  const before = await Promise.all(ids.map((treeId) => loadRuleTree(tx, treeId)));
  const result = await write();
  const violations: RuleViolationView[] = [];
  for (const [index, treeId] of ids.entries()) {
    const after = await loadRuleTree(tx, treeId);
    const settings = await ruleSettingsFor(tx, treeId);
    violations.push(...newViolations(before[index]!, after, settings).map(view));
  }
  return { result, violations };
}

/** Báo lỗi như guardRules: vi phạm mức Áp dụng luôn chặn; Cảnh báo chặn nếu chưa chấp nhận. */
export function assertRuleViolations(
  violations: RuleViolationView[],
  acceptWarnings: boolean | undefined,
) {
  const enforced = violations.filter((violation) => violation.level === "ENFORCE");
  if (enforced.length)
    throw new BadRequestException({
      code: "RULE_VIOLATION",
      message: enforced.map((violation) => violation.message).join(". "),
      violations: enforced,
    });
  const warnings = violations.filter((violation) => violation.level === "WARN");
  if (warnings.length && !acceptWarnings)
    throw new ConflictException({
      code: "RULE_WARNINGS",
      message: warnings.map((violation) => violation.message).join(". "),
      violations: warnings,
    });
}
