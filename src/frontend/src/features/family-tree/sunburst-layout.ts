import type { FamilyBranch } from "./hierarchy";

/**
 * Vòng hậu duệ: gốc ở tâm, mỗi đời là một vòng gồm hai dải đồng tâm. Dải trong là người trong
 * họ, dải ngoài là vợ/chồng của họ (chia theo số con với từng người). Con nằm ngay ngoài phần
 * dải của cha/mẹ tương ứng, nên nhìn theo bán kính là thấy cả gia đình.
 */

export type SunburstArc = {
  id: string;
  kind: "blood" | "partner";
  level: number;
  start: number;
  end: number;
  inner: number;
  outer: number;
  /** Người trong họ mà vợ/chồng này đi kèm. */
  hostId?: string;
  /** Còn đời con cháu chưa vẽ vì vượt quá số đời hiển thị. */
  truncated?: boolean;
};

export type SunburstLayout = {
  arcs: SunburstArc[];
  /** Bán kính ngoài cùng. */
  radius: number;
  centerRadius: number;
  /** Nhiều gốc thì tâm là nút ảo "Dòng họ". */
  virtualCenter: boolean;
  /** Bán kính giữa dải trong của từng tầng, để đặt nhãn đời. */
  levels: Array<{ level: number; inner: number; outer: number }>;
};

const CENTER_RADIUS = 58;
const GAP = 2;
const bloodThickness = (level: number) => Math.max(34, 66 - level * 4);
const partnerThickness = (level: number) => Math.max(13, 21 - level);

export function sunburstLayout(forest: FamilyBranch[], maxLevels: number): SunburstLayout {
  const virtualCenter = forest.length !== 1;
  const arcs: SunburstArc[] = [];
  const levels = new Map<number, { inner: number; outer: number }>();
  // Tầng 0 là tâm (gốc duy nhất hoặc nút ảo); dải vợ/chồng của gốc bao quanh tâm.
  const bandStart = (level: number): number => {
    if (level === 0) return 0;
    if (level === 1) return CENTER_RADIUS + (virtualCenter ? GAP : partnerThickness(0) + GAP);
    return bandStart(level - 1) + bloodThickness(level - 1) + partnerThickness(level - 1) + GAP;
  };

  const place = (branch: FamilyBranch, start: number, end: number, level: number) => {
    const inner = bandStart(level);
    const outer = level === 0 ? CENTER_RADIUS : inner + bloodThickness(level);
    const hasChildren = branch.groups.some((group) => group.children.length);
    const truncated = hasChildren && level + 1 >= maxLevels;
    arcs.push({ id: branch.personId, kind: "blood", level, start, end, inner, outer, truncated });
    if (level > 0 && !levels.has(level)) levels.set(level, { inner, outer });
    const span = end - start;
    let cursor = start;
    for (const group of branch.groups) {
      const groupEnd = cursor + (span * group.weight) / Math.max(branch.weight, 1e-9);
      if (group.partnerId)
        arcs.push({
          id: group.partnerId,
          kind: "partner",
          level,
          start: cursor,
          end: groupEnd,
          inner: outer,
          outer: outer + partnerThickness(level),
          hostId: branch.personId,
        });
      if (!truncated) {
        const total = group.children.reduce((sum, child) => sum + child.weight, 0) || 1;
        let childCursor = cursor;
        for (const child of group.children) {
          const childEnd = childCursor + ((groupEnd - cursor) * child.weight) / total;
          place(child, childCursor, childEnd, level + 1);
          childCursor = childEnd;
        }
      }
      cursor = groupEnd;
    }
  };

  const full = Math.PI * 2;
  if (virtualCenter) {
    const total = forest.reduce((sum, branch) => sum + branch.weight, 0) || 1;
    let cursor = -Math.PI / 2;
    for (const branch of forest) {
      const end = cursor + (full * branch.weight) / total;
      place(branch, cursor, end, 1);
      cursor = end;
    }
  } else if (forest[0]) place(forest[0], -Math.PI / 2, -Math.PI / 2 + full, 0);

  const radius = Math.max(CENTER_RADIUS, ...arcs.map((arc) => arc.outer));
  return {
    arcs,
    radius,
    centerRadius: CENTER_RADIUS,
    virtualCenter,
    levels: [...levels].map(([level, value]) => ({ level, ...value })),
  };
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Đường viền của một cung (hình vành khăn), hoặc hình tròn nếu bán kính trong là 0. */
export function arcPath(inner: number, outer: number, start: number, end: number) {
  const span = end - start;
  if (span >= Math.PI * 2 - 1e-6) {
    if (inner <= 0)
      return `M${round(outer)} 0A${round(outer)} ${round(outer)} 0 1 1 ${round(-outer)} 0A${round(outer)} ${round(outer)} 0 1 1 ${round(outer)} 0Z`;
    return `M${round(outer)} 0A${round(outer)} ${round(outer)} 0 1 1 ${round(-outer)} 0A${round(outer)} ${round(outer)} 0 1 1 ${round(outer)} 0ZM${round(inner)} 0A${round(inner)} ${round(inner)} 0 1 0 ${round(-inner)} 0A${round(inner)} ${round(inner)} 0 1 0 ${round(inner)} 0Z`;
  }
  const large = span > Math.PI ? 1 : 0;
  const p = (radius: number, angle: number) =>
    `${round(radius * Math.cos(angle))} ${round(radius * Math.sin(angle))}`;
  if (inner <= 0)
    return `M0 0L${p(outer, start)}A${round(outer)} ${round(outer)} 0 ${large} 1 ${p(outer, end)}Z`;
  return `M${p(outer, start)}A${round(outer)} ${round(outer)} 0 ${large} 1 ${p(outer, end)}L${p(inner, end)}A${round(inner)} ${round(inner)} 0 ${large} 0 ${p(inner, start)}Z`;
}
