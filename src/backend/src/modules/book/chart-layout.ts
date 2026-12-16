import type { ChartDirection } from "@family-tree/shared-types";

export type ChartMetrics = {
  direction: ChartDirection;
  boxWidth: number;
  boxHeight: number;
  coupleGap: number;
  siblingGap: number;
  generationGap: number;
  continuationStub: number;
  noteSpace: number;
};

export type ChartArea = { width: number; height: number };

export type ChartFamily = {
  partnerIds: string[];
  groups: Array<{ partnerId: string | null; childIds: string[] }>;
};
export type FamilyOf = (id: string) => ChartFamily;

export type ChartPlan = {
  rootId: string;
  depth: number;
};

export type ChartPoint = { x: number; y: number };
export type ChartLine = { from: ChartPoint; to: ChartPoint };

export type PlacedBlock = {
  id: string;
  level: number;
  x: number;
  y: number;
  partners: Array<{ id: string; x: number; y: number }>;
  continues: boolean;
  continuation: { lines: ChartLine[]; label: ChartPoint } | null;
};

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

const toPage = (
  direction: ChartDirection,
  main: number,
  cross: number,
): ChartPoint =>
  direction === "vertical" ? { x: main, y: cross } : { x: cross, y: main };

export function subtreeDepth(
  id: string,
  familyOf: FamilyOf,
  memo = new Map<string, number>(),
): number {
  const cached = memo.get(id);
  if (cached !== undefined) return cached;
  memo.set(id, 1);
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

class Geometry {
  private readonly extents = new Map<string, number>();
  readonly mainBox: number;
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

  blockExtent(id: string) {
    const partners = this.familyOf(id).partnerIds.length;
    return this.mainBox + partners * (this.mainBox + this.m.coupleGap);
  }

  groups(id: string, level: number) {
    if (level + 1 >= this.plan.depth) return [];
    return this.familyOf(id).groups.filter(
      (group) => group.childIds.length > 0,
    );
  }

  anchor(id: string, partnerId: string | null) {
    const { mainBox: B } = this;
    const G = this.m.coupleGap;
    if (partnerId === null) return B / 2;
    const index = Math.max(0, this.familyOf(id).partnerIds.indexOf(partnerId));
    return B + index * (B + G) + G / 2;
  }

  anchorFromMiddle(_id: string, partnerId: string | null) {
    return partnerId !== null;
  }

  rowExtent(ids: string[], level: number) {
    return (
      ids.reduce((sum, id) => sum + this.extent(id, level), 0) +
      this.m.siblingGap * Math.max(0, ids.length - 1)
    );
  }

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

  size() {
    const main = this.extent(this.plan.rootId, 0);
    const note = continuingBranches(this.plan, this.familyOf).length
      ? this.m.noteSpace
      : 0;
    const cross =
      this.plan.depth * this.crossBox +
      (this.plan.depth - 1) * this.m.generationGap +
      note;
    return this.m.direction === "vertical"
      ? { width: main, height: cross }
      : { width: cross, height: main };
  }
}

const scaleFor = (size: { width: number; height: number }, area: ChartArea) =>
  Math.min(1, area.width / size.width, area.height / size.height);

export function bottomRow(plan: ChartPlan, familyOf: FamilyOf) {
  let row = [plan.rootId];
  for (let level = 1; level < plan.depth; level++)
    row = row.flatMap((id) => childrenOf(familyOf(id)));
  return plan.depth > 1 ? row : [];
}

export function continuingBranches(plan: ChartPlan, familyOf: FamilyOf) {
  return bottomRow(plan, familyOf).filter(
    (id) => childrenOf(familyOf(id)).length > 0,
  );
}

export function planCharts(
  rootId: string,
  familyOf: FamilyOf,
  maxGenerations: number,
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
    const plan: ChartPlan = { rootId: id, depth };
    plans.push(plan);
    queue.push(...continuingBranches(plan, familyOf));
  }
  return plans;
}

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
    const continues = level === plan.depth - 1 && childrenOf(family).length > 0;
    let continuation: PlacedBlock["continuation"] = null;
    if (continues) {
      const endCross = cross + crossBox + m.continuationStub;
      const anchorMains: number[] = [];
      const lines = family.groups
        .filter((group) => group.childIds.length > 0)
        .map((group) => {
          const anchorMain = blockStart + g.anchor(id, group.partnerId);
          const middle = g.anchorFromMiddle(id, group.partnerId);
          anchorMains.push(anchorMain);
          return line(
            anchorMain,
            cross + (middle ? crossBox / 2 : crossBox),
            anchorMain,
            endCross,
          );
        });
      const labelMain =
        (Math.min(...anchorMains) + Math.max(...anchorMains)) / 2;
      continuation = { lines, label: page(labelMain, endCross) };
    }
    blocks.push({
      id,
      level,
      ...page(blockStart, cross),
      partners: family.partnerIds.map((partnerId, index) => ({
        id: partnerId,
        ...page(blockStart + (index + 1) * (mainBox + m.coupleGap), cross),
      })),
      continues,
      continuation,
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
