/**
 * Sơ đồ gia phả trong file PDF. Mỗi sơ đồ (một "hình") vẽ một người cùng con cháu xuống tối đa N đời.
 * Sơ đồ đầu tiên bắt đầu từ người đứng đầu; người ở đời cuối của hình còn con cháu thì được vẽ tiếp ở
 * sơ đồ bắt đầu từ chính họ, nên với N = 3 các sơ đồ là đời 1–3, rồi 3–5, rồi 5–7…
 *
 * Hai hướng:
 * - Dọc: các đời xếp từ trên xuống, anh chị em từ trái sang phải, vợ/chồng ở cùng hàng bên phải.
 * - Ngang: các đời xếp từ trái sang phải, anh chị em từ trên xuống, vợ/chồng ở cùng cột bên dưới.
 *
 * Bố cục tính theo hai trục: trục "dọc theo đời" (main: x khi dọc, y khi ngang) và trục "giữa các
 * đời" (cross: y khi dọc, x khi ngang), rồi đổi sang toạ độ trang theo hướng. Có nhiều vợ/chồng thì
 * con của từng người được nối từ ô của người vợ/chồng đó, thành nhánh riêng. Toàn hàm thuần, đơn vị
 * là point của PDF.
 */

import type { ChartDirection } from "@family-tree/shared-types";

export type ChartMetrics = {
  direction: ChartDirection;
  /** Cỡ ô trên trang, như nhau ở cả hai hướng. */
  boxWidth: number;
  boxHeight: number;
  /** Khoảng cách giữa một người và vợ/chồng. */
  coupleGap: number;
  /** Khoảng cách giữa hai gia đình cạnh nhau trong cùng một đời. */
  siblingGap: number;
  /** Khoảng cách giữa hai đời. */
  generationGap: number;
  /** Quá lớn thì chia các con của người đứng đầu ra nhiều phần, để không thu nhỏ dưới mức này. */
  minScale: number;
};

export type ChartArea = { width: number; height: number };

/** Gia đình của một người: vợ/chồng theo thứ tự, các con gom theo người cha/mẹ còn lại. */
export type ChartFamily = {
  partnerIds: string[];
  groups: Array<{ partnerId: string | null; childIds: string[] }>;
};
export type FamilyOf = (id: string) => ChartFamily;

export type ChartPlan = {
  rootId: string;
  /** Số đời vẽ trong hình, tính cả người đứng đầu. */
  depth: number;
  /** Các con của người đứng đầu được vẽ trong hình. Null: tất cả. */
  childIds: string[] | null;
  /** Phần mấy trên tổng số phần, khi các con của người đứng đầu phải chia ra nhiều hình. */
  part: { index: number; total: number } | null;
};

/** Toạ độ trên trang, chưa nhân tỉ lệ. */
export type ChartPoint = { x: number; y: number };
export type ChartLine = { from: ChartPoint; to: ChartPoint };

export type PlacedBlock = {
  id: string;
  level: number;
  /** Góc trên trái của ô người trong họ. */
  x: number;
  y: number;
  /** Góc trên trái ô của từng vợ/chồng. */
  partners: Array<{ id: string; x: number; y: number }>;
  /** Ở đời cuối của hình nhưng còn con cháu: vẽ tiếp ở hình khác. */
  continues: boolean;
};

/** Đường từ điểm nối của cha mẹ tới các con, gồm các đoạn thẳng. */
export type ChartLink = {
  parentId: string;
  partnerId: string | null;
  lines: ChartLine[];
};

export type ChartLayout = {
  direction: ChartDirection;
  blocks: PlacedBlock[];
  links: ChartLink[];
  width: number;
  height: number;
  scale: number;
};

const childrenOf = (family: ChartFamily) =>
  family.groups.flatMap((group) => group.childIds);

/** Đổi toạ độ (dọc theo đời, giữa các đời) sang toạ độ trang. */
const toPage = (
  direction: ChartDirection,
  main: number,
  cross: number,
): ChartPoint =>
  direction === "vertical" ? { x: main, y: cross } : { x: cross, y: main };

/** Số đời từ một người xuống người con cháu xa nhất, tính cả người đó. */
export function subtreeDepth(
  id: string,
  familyOf: FamilyOf,
  memo = new Map<string, number>(),
): number {
  const cached = memo.get(id);
  if (cached !== undefined) return cached;
  memo.set(id, 1); // chặn vòng lặp nếu dữ liệu lỗi
  const children = childrenOf(familyOf(id));
  const value =
    1 +
    (children.length
      ? Math.max(
          ...children.map((child) => subtreeDepth(child, familyOf, memo)),
        )
      : 0);
  memo.set(id, value);
  return value;
}

/** Kích thước và vị trí tương đối trong một hình, theo trục main/cross. */
class Geometry {
  private readonly extents = new Map<string, number>();
  /** Cỡ ô dọc theo đời. */
  readonly mainBox: number;
  /** Cỡ ô theo hướng giữa các đời. */
  readonly crossBox: number;

  constructor(
    readonly plan: ChartPlan,
    readonly familyOf: FamilyOf,
    readonly m: ChartMetrics,
  ) {
    const vertical = m.direction === "vertical";
    this.mainBox = vertical ? m.boxWidth : m.boxHeight;
    this.crossBox = vertical ? m.boxHeight : m.boxWidth;
  }

  /** Bề dài của người cùng các vợ/chồng, dọc theo đời. */
  blockExtent(id: string) {
    const partners = this.familyOf(id).partnerIds.length;
    return this.mainBox + partners * (this.mainBox + this.m.coupleGap);
  }

  /** Các nhóm con được vẽ dưới một người ở đời `level` của hình. */
  groups(id: string, level: number) {
    if (level + 1 >= this.plan.depth) return [];
    const allowed =
      id === this.plan.rootId && this.plan.childIds
        ? new Set(this.plan.childIds)
        : null;
    return this.familyOf(id)
      .groups.map((group) => ({
        partnerId: group.partnerId,
        childIds: allowed
          ? group.childIds.filter((child) => allowed.has(child))
          : group.childIds,
      }))
      .filter((group) => group.childIds.length > 0);
  }

  /** Điểm nối tới các con, tính từ đầu khối gia đình dọc theo đời. */
  anchor(id: string, partnerId: string | null) {
    const { mainBox: B } = this;
    const G = this.m.coupleGap;
    if (partnerId === null) return B / 2;
    const partners = this.familyOf(id).partnerIds;
    if (partners.length === 1) return B + G / 2;
    const index = partners.indexOf(partnerId);
    return B + G + index * (B + G) + B / 2;
  }

  /** Một vợ/chồng: nối từ giữa đường hôn nhân. Nhiều vợ/chồng: nối từ cạnh ô của từng người. */
  anchorFromMiddle(id: string, partnerId: string | null) {
    return partnerId !== null && this.familyOf(id).partnerIds.length === 1;
  }

  rowExtent(ids: string[], level: number) {
    return (
      ids.reduce((sum, id) => sum + this.extent(id, level), 0) +
      this.m.siblingGap * Math.max(0, ids.length - 1)
    );
  }

  /** Bề dài cả nhánh của một người (kể cả con cháu trong hình), dọc theo đời. */
  extent(id: string, level: number): number {
    const key = `${id}:${level}`;
    const cached = this.extents.get(key);
    if (cached !== undefined) return cached;
    const children = this.groups(id, level).flatMap((group) => group.childIds);
    const value = Math.max(
      this.blockExtent(id),
      children.length ? this.rowExtent(children, level + 1) : 0,
    );
    this.extents.set(key, value);
    return value;
  }

  /** Cỡ hình trên trang. */
  size() {
    const main = this.extent(this.plan.rootId, 0);
    const cross =
      this.plan.depth * this.crossBox +
      (this.plan.depth - 1) * this.m.generationGap;
    return this.m.direction === "vertical"
      ? { width: main, height: cross }
      : { width: cross, height: main };
  }
}

const scaleFor = (size: { width: number; height: number }, area: ChartArea) =>
  Math.min(1, area.width / size.width, area.height / size.height);

const fits = (
  plan: ChartPlan,
  familyOf: FamilyOf,
  area: ChartArea,
  m: ChartMetrics,
) => scaleFor(new Geometry(plan, familyOf, m).size(), area) >= m.minScale;

/** Các hình cho một người đứng đầu: vừa trang thì một hình, quá lớn thì chia các con thành nhiều phần. */
function plansFor(
  rootId: string,
  depth: number,
  familyOf: FamilyOf,
  area: ChartArea,
  m: ChartMetrics,
): ChartPlan[] {
  const whole: ChartPlan = { rootId, depth, childIds: null, part: null };
  if (fits(whole, familyOf, area, m)) return [whole];
  const groups: string[][] = [];
  let current: string[] = [];
  for (const child of childrenOf(familyOf(rootId))) {
    const candidate = [...current, child];
    if (
      current.length &&
      !fits(
        { rootId, depth, childIds: candidate, part: null },
        familyOf,
        area,
        m,
      )
    ) {
      groups.push(current);
      current = [child];
    } else current = candidate;
  }
  if (current.length) groups.push(current);
  if (groups.length < 2) return [whole];
  return groups.map((childIds, index) => ({
    rootId,
    depth,
    childIds,
    part: { index: index + 1, total: groups.length },
  }));
}

/** Những người ở đời cuối của hình, theo thứ tự anh trước em sau. */
export function bottomRow(plan: ChartPlan, familyOf: FamilyOf) {
  let row = [plan.rootId];
  for (let level = 1; level < plan.depth; level++)
    row = row.flatMap((id) =>
      id === plan.rootId && plan.childIds
        ? plan.childIds
        : childrenOf(familyOf(id)),
    );
  return plan.depth > 1 ? row : [];
}

/**
 * Toàn bộ hình của cuốn sách. Hình đầu vẽ từ người đứng đầu xuống tối đa N đời; mỗi người ở đời
 * cuối còn con cháu thì có hình riêng bắt đầu từ chính họ, nên các đời không gối nhau:
 * với N = 3 là đời 1–3, rồi 3–5, rồi 5–7…
 */
export function planCharts(
  rootId: string,
  familyOf: FamilyOf,
  maxGenerations: number,
  area: ChartArea,
  m: ChartMetrics,
): ChartPlan[] {
  const depths = new Map<string, number>();
  const plans: ChartPlan[] = [];
  const planned = new Set<string>();
  const queue = [rootId];
  while (queue.length) {
    const id = queue.shift()!;
    if (planned.has(id)) continue;
    planned.add(id);
    const depth = Math.min(maxGenerations, subtreeDepth(id, familyOf, depths));
    if (depth < 2) continue;
    for (const plan of plansFor(id, depth, familyOf, area, m)) {
      plans.push(plan);
      queue.push(
        ...bottomRow(plan, familyOf).filter(
          (child) => childrenOf(familyOf(child)).length > 0,
        ),
      );
    }
  }
  return plans;
}

/** Toạ độ từng ô trong một hình. Mỗi gia đình nằm giữa các con của mình (phía trên hoặc bên trái). */
export function layoutChart(
  plan: ChartPlan,
  familyOf: FamilyOf,
  area: ChartArea,
  m: ChartMetrics,
): ChartLayout {
  const g = new Geometry(plan, familyOf, m);
  const { mainBox, crossBox } = g;
  const page = (main: number, cross: number) => toPage(m.direction, main, cross);
  const line = (
    fromMain: number,
    fromCross: number,
    toMain: number,
    toCross: number,
  ): ChartLine => ({
    from: page(fromMain, fromCross),
    to: page(toMain, toCross),
  });
  const blocks: PlacedBlock[] = [];
  const links: ChartLink[] = [];
  const clamp = (value: number, min: number, max: number) =>
    Math.min(Math.max(value, min), Math.max(min, max));

  /** Đặt gia đình của `id` trong khoảng bắt đầu từ `start`, trả về vị trí ô của người đó. */
  const place = (id: string, level: number, start: number): number => {
    const family = familyOf(id);
    const extent = g.extent(id, level);
    const blockExtent = g.blockExtent(id);
    const cross = level * (crossBox + m.generationGap);
    const groups = g.groups(id, level);
    const children = groups.flatMap((group) => group.childIds);
    let blockStart = start + (extent - blockExtent) / 2;
    if (children.length) {
      const row = g.rowExtent(children, level + 1);
      const anchors = groups.map((group) => g.anchor(id, group.partnerId));
      const anchorCenter = (Math.min(...anchors) + Math.max(...anchors)) / 2;
      let childStart: number;
      if (row >= blockExtent) {
        childStart = start + (extent - row) / 2;
        blockStart = clamp(
          childStart + row / 2 - anchorCenter,
          start,
          start + extent - blockExtent,
        );
      } else {
        blockStart = start + (extent - blockExtent) / 2;
        childStart = clamp(
          blockStart + anchorCenter - row / 2,
          start,
          start + extent - row,
        );
      }
      const centers = new Map<string, number>();
      for (const child of children) {
        const childMain = place(child, level + 1, childStart);
        centers.set(child, childMain + mainBox / 2);
        childStart += g.extent(child, level + 1) + m.siblingGap;
      }
      groups.forEach((group, index) => {
        const middle = g.anchorFromMiddle(id, group.partnerId);
        const anchorMain = blockStart + g.anchor(id, group.partnerId);
        const anchorCross = cross + (middle ? crossBox / 2 : crossBox);
        // So le các thanh nối để nhánh của từng vợ/chồng không chồng lên nhau.
        const barCross =
          cross +
          crossBox +
          m.generationGap / 2 +
          (index - (groups.length - 1) / 2) * 5;
        const childCross = cross + crossBox + m.generationGap;
        const childMains = group.childIds.map((child) => centers.get(child)!);
        const mains = [anchorMain, ...childMains];
        links.push({
          parentId: id,
          partnerId: group.partnerId,
          lines: [
            line(anchorMain, anchorCross, anchorMain, barCross),
            line(Math.min(...mains), barCross, Math.max(...mains), barCross),
            ...childMains.map((childMain) =>
              line(childMain, barCross, childMain, childCross),
            ),
          ],
        });
      });
    }
    blocks.push({
      id,
      level,
      ...page(blockStart, cross),
      partners: family.partnerIds.map((partnerId, index) => ({
        id: partnerId,
        ...page(blockStart + (index + 1) * (mainBox + m.coupleGap), cross),
      })),
      continues: level === plan.depth - 1 && childrenOf(family).length > 0,
    });
    return blockStart;
  };

  place(plan.rootId, 0, 0);
  const size = g.size();
  return {
    direction: m.direction,
    blocks,
    links,
    ...size,
    scale: scaleFor(size, area),
  };
}
