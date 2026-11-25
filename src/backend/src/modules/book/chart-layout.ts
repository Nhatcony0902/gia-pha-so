/**
 * Sơ đồ gia phả trong file PDF. Mỗi sơ đồ (một "hình") vẽ một người cùng con cháu xuống tối đa N đời.
 * Sơ đồ đầu tiên bắt đầu từ người đứng đầu; người ở hàng cuối còn con cháu thì được vẽ tiếp ở sơ đồ
 * bắt đầu từ chính họ, nên với N = 3 các sơ đồ là đời 1–3, rồi 3–5, rồi 5–7…
 *
 * Mỗi người vẽ kèm vợ/chồng ở cùng hàng. Có nhiều vợ/chồng thì con của từng người được nối xuống
 * từ ô của người vợ/chồng đó, thành nhánh riêng. Toàn hàm thuần, đơn vị là point của PDF.
 */

export type ChartMetrics = {
  boxWidth: number;
  boxHeight: number;
  /** Khoảng cách giữa một người và vợ/chồng. */
  coupleGap: number;
  /** Khoảng cách giữa hai gia đình cạnh nhau. */
  gapX: number;
  /** Khoảng cách giữa hai đời. */
  gapY: number;
  /** Rộng quá thì chia các con của người đứng đầu ra nhiều phần, để không thu nhỏ dưới mức này. */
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

export type PlacedBlock = {
  id: string;
  level: number;
  /** Góc trên trái của ô người trong họ, chưa nhân tỉ lệ. */
  x: number;
  y: number;
  partners: Array<{ id: string; x: number }>;
  /** Ở hàng cuối của hình nhưng còn con cháu: vẽ tiếp ở hình khác. */
  continues: boolean;
};

/** Đường từ điểm nối của cha mẹ xuống các con. */
export type ChartLink = {
  parentId: string;
  partnerId: string | null;
  anchorX: number;
  anchorY: number;
  barY: number;
  childXs: number[];
  childY: number;
};

export type ChartLayout = {
  blocks: PlacedBlock[];
  links: ChartLink[];
  width: number;
  height: number;
  scale: number;
};

const childrenOf = (family: ChartFamily) =>
  family.groups.flatMap((group) => group.childIds);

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

/** Kích thước và vị trí tương đối trong một hình. */
class Geometry {
  private readonly widths = new Map<string, number>();

  constructor(
    readonly plan: ChartPlan,
    readonly familyOf: FamilyOf,
    readonly m: ChartMetrics,
  ) {}

  blockWidth(id: string) {
    const partners = this.familyOf(id).partnerIds.length;
    return this.m.boxWidth + partners * (this.m.boxWidth + this.m.coupleGap);
  }

  /** Các nhóm con được vẽ dưới một người ở hàng `level`. */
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

  /** Điểm nối xuống các con, tính từ mép trái của gia đình. */
  anchor(id: string, partnerId: string | null) {
    const { boxWidth: W, coupleGap: G } = this.m;
    if (partnerId === null) return W / 2;
    const partners = this.familyOf(id).partnerIds;
    if (partners.length === 1) return W + G / 2;
    const index = partners.indexOf(partnerId);
    return W + G + index * (W + G) + W / 2;
  }

  /** Một vợ/chồng: nối từ giữa đường hôn nhân. Nhiều vợ/chồng: nối từ đáy ô của từng người. */
  anchorFromMiddle(id: string, partnerId: string | null) {
    return partnerId !== null && this.familyOf(id).partnerIds.length === 1;
  }

  rowWidth(ids: string[], level: number) {
    return (
      ids.reduce((sum, id) => sum + this.width(id, level), 0) +
      this.m.gapX * Math.max(0, ids.length - 1)
    );
  }

  width(id: string, level: number): number {
    const key = `${id}:${level}`;
    const cached = this.widths.get(key);
    if (cached !== undefined) return cached;
    const children = this.groups(id, level).flatMap((group) => group.childIds);
    const value = Math.max(
      this.blockWidth(id),
      children.length ? this.rowWidth(children, level + 1) : 0,
    );
    this.widths.set(key, value);
    return value;
  }

  size() {
    return {
      width: this.width(this.plan.rootId, 0),
      height:
        this.plan.depth * this.m.boxHeight +
        (this.plan.depth - 1) * this.m.gapY,
    };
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

/** Các hình cho một người đứng đầu: vừa trang thì một hình, quá rộng thì chia các con thành nhiều phần. */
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

/** Những người ở hàng cuối của hình, theo thứ tự trái sang phải. */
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
 * Toàn bộ hình của cuốn sách. Hình đầu vẽ từ người đứng đầu xuống tối đa N đời; mỗi người ở hàng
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

/** Toạ độ từng ô trong một hình. Mỗi gia đình nằm giữa phía trên các con của mình. */
export function layoutChart(
  plan: ChartPlan,
  familyOf: FamilyOf,
  area: ChartArea,
  m: ChartMetrics,
): ChartLayout {
  const g = new Geometry(plan, familyOf, m);
  const blocks: PlacedBlock[] = [];
  const links: ChartLink[] = [];
  const clamp = (value: number, min: number, max: number) =>
    Math.min(Math.max(value, min), Math.max(min, max));

  /** Đặt gia đình của `id` trong khoảng bắt đầu từ `left`, trả về toạ độ ô của người đó. */
  const place = (id: string, level: number, left: number): number => {
    const family = familyOf(id);
    const width = g.width(id, level);
    const blockWidth = g.blockWidth(id);
    const y = level * (m.boxHeight + m.gapY);
    const groups = g.groups(id, level);
    const children = groups.flatMap((group) => group.childIds);
    let blockLeft = left + (width - blockWidth) / 2;
    if (children.length) {
      const row = g.rowWidth(children, level + 1);
      const anchors = groups.map((group) => g.anchor(id, group.partnerId));
      const anchorCenter = (Math.min(...anchors) + Math.max(...anchors)) / 2;
      let childLeft: number;
      if (row >= blockWidth) {
        childLeft = left + (width - row) / 2;
        blockLeft = clamp(
          childLeft + row / 2 - anchorCenter,
          left,
          left + width - blockWidth,
        );
      } else {
        blockLeft = left + (width - blockWidth) / 2;
        childLeft = clamp(
          blockLeft + anchorCenter - row / 2,
          left,
          left + width - row,
        );
      }
      const centers = new Map<string, number>();
      for (const child of children) {
        const childX = place(child, level + 1, childLeft);
        centers.set(child, childX + m.boxWidth / 2);
        childLeft += g.width(child, level + 1) + m.gapX;
      }
      groups.forEach((group, index) => {
        const middle = g.anchorFromMiddle(id, group.partnerId);
        links.push({
          parentId: id,
          partnerId: group.partnerId,
          anchorX: blockLeft + g.anchor(id, group.partnerId),
          anchorY: y + (middle ? m.boxHeight / 2 : m.boxHeight),
          // So le các thanh ngang để nhánh của từng vợ/chồng không chồng lên nhau.
          barY:
            y +
            m.boxHeight +
            m.gapY / 2 +
            (index - (groups.length - 1) / 2) * 5,
          childXs: group.childIds.map((child) => centers.get(child)!),
          childY: y + m.boxHeight + m.gapY,
        });
      });
    }
    blocks.push({
      id,
      level,
      x: blockLeft,
      y,
      partners: family.partnerIds.map((partnerId, index) => ({
        id: partnerId,
        x: blockLeft + (index + 1) * (m.boxWidth + m.coupleGap),
      })),
      continues: level === plan.depth - 1 && childrenOf(family).length > 0,
    });
    return blockLeft;
  };

  place(plan.rootId, 0, 0);
  const size = g.size();
  return { blocks, links, ...size, scale: scaleFor(size, area) };
}
