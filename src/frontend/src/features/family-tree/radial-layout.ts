import type { MarriageStatus } from "@family-tree/shared-types";
import { branchHeight, type FamilyBranch } from "./hierarchy";

/**
 * Cây tỏa tròn: gốc ở giữa, mỗi vòng là một đời hậu duệ. Góc của mỗi nhánh tỷ lệ với số "chỗ"
 * (lá) bên trong; vợ/chồng là nút nhỏ đứng cạnh người trong họ trên cùng vòng.
 */

export type RadialNode = {
  id: string;
  kind: "blood" | "partner" | "center";
  x: number;
  y: number;
  /** Góc (radian) dùng để xoay nhãn; nút ở giữa thì null (nhãn nằm ngang). */
  angle: number | null;
  depth: number;
  /** Người trong họ mà vợ/chồng này đi kèm. */
  hostId?: string;
};

export type RadialLink = {
  kind: "child" | "partner";
  path: string;
  /** Người ở hai đầu, để tô sáng hoặc làm mờ. */
  parentIds: string[];
  childId?: string;
  marriageStatus?: MarriageStatus | "CO_PARENT" | null;
};

export type RadialLayout = {
  nodes: RadialNode[];
  links: RadialLink[];
  rings: Array<{ depth: number; radius: number; sampleId: string }>;
  radius: number;
  /** Nhiều gốc thì có nút ảo ở giữa. */
  virtualCenter: boolean;
};

const UNIT_ARC = 46;
const MIN_RING = 150;
const PARTNER_ARC = 34;
const CENTER_PARTNER_RADIUS = 46;

const point = (radius: number, angle: number) => ({
  x: radius * Math.cos(angle),
  y: radius * Math.sin(angle),
});
const round = (value: number) => Math.round(value * 10) / 10;

function curve(
  from: { x: number; y: number },
  fromRadius: number,
  fromAngle: number,
  toRadius: number,
  toAngle: number,
) {
  const to = point(toRadius, toAngle);
  const middle = (fromRadius + toRadius) / 2;
  // Xuất phát từ cụm ở giữa thì không có hướng riêng: uốn theo hướng của con.
  const c1 = point(middle, fromRadius <= CENTER_PARTNER_RADIUS + 1 ? toAngle : fromAngle);
  const c2 = point(middle, toAngle);
  return `M${round(from.x)} ${round(from.y)}C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(to.x)} ${round(to.y)}`;
}

export function radialLayout(forest: FamilyBranch[]): RadialLayout {
  const virtualCenter = forest.length !== 1;
  const offset = virtualCenter ? 1 : 0;
  const totalWeight = forest.reduce((total, branch) => total + branch.weight, 0) || 1;
  const height =
    Math.max(0, ...forest.map((branch) => branchHeight(branch))) + offset;
  const ring = Math.max(
    MIN_RING,
    height ? (UNIT_ARC * totalWeight) / (2 * Math.PI * height) : MIN_RING,
  );
  const nodes: RadialNode[] = [];
  const links: RadialLink[] = [];
  const rings = new Map<number, { radius: number; sampleId: string }>();

  const place = (
    branch: FamilyBranch,
    start: number,
    span: number,
    level: number,
    parent: { x: number; y: number; radius: number; angle: number; ids: string[] } | null,
  ) => {
    const radius = level * ring;
    const angle = start + span / 2;
    const self =
      level === 0 ? { x: 0, y: 0 } : point(radius, angle);
    nodes.push({
      id: branch.personId,
      kind: "blood",
      ...self,
      angle: level === 0 ? null : angle,
      depth: level,
    });
    if (level > 0 && !rings.has(level)) rings.set(level, { radius, sampleId: branch.personId });
    if (parent)
      links.push({
        kind: "child",
        path: curve(parent, parent.radius, parent.angle, radius, angle),
        parentIds: parent.ids,
        childId: branch.personId,
      });
    // Vợ/chồng xếp xen kẽ hai bên người trong họ.
    const partnerGroups = branch.groups.filter((group) => group.partnerId);
    const partnerPoint = new Map<string, { x: number; y: number; angle: number }>();
    partnerGroups.forEach((group, index) => {
      const side = index % 2 === 0 ? 1 : -1;
      const step = Math.floor(index / 2) + 1;
      let position: { x: number; y: number };
      let partnerAngle: number;
      if (level === 0) {
        partnerAngle = -Math.PI / 2 + (index - (partnerGroups.length - 1) / 2) * 0.9 + Math.PI;
        position = point(CENTER_PARTNER_RADIUS, partnerAngle);
      } else {
        partnerAngle = angle + side * step * (PARTNER_ARC / radius);
        position = point(radius, partnerAngle);
      }
      partnerPoint.set(group.partnerId!, { ...position, angle: partnerAngle });
      nodes.push({
        id: group.partnerId!,
        kind: "partner",
        ...position,
        angle: level === 0 ? null : partnerAngle,
        depth: level,
        hostId: branch.personId,
      });
      links.push({
        kind: "partner",
        path: `M${round(self.x)} ${round(self.y)}L${round(position.x)} ${round(position.y)}`,
        parentIds: [branch.personId, group.partnerId!],
        marriageStatus: group.marriageStatus,
      });
    });
    let cursor = start;
    for (const group of branch.groups) {
      const groupSpan = (span * group.weight) / Math.max(branch.weight, 1e-9);
      const partner = group.partnerId ? partnerPoint.get(group.partnerId) : undefined;
      const origin = partner
        ? { x: (self.x + partner.x) / 2, y: (self.y + partner.y) / 2 }
        : self;
      const originRadius = Math.hypot(origin.x, origin.y);
      const originAngle = level === 0 ? 0 : Math.atan2(origin.y, origin.x);
      let childCursor = cursor;
      const childTotal = group.children.reduce((total, child) => total + child.weight, 0) || 1;
      for (const child of group.children) {
        const childSpan = (groupSpan * child.weight) / childTotal;
        place(child, childCursor, childSpan, level + 1, {
          ...origin,
          radius: originRadius,
          angle: originAngle,
          ids: [branch.personId, ...(group.partnerId ? [group.partnerId] : [])],
        });
        childCursor += childSpan;
      }
      cursor += groupSpan;
    }
  };

  let cursor = -Math.PI / 2;
  if (virtualCenter) {
    nodes.push({ id: "__center__", kind: "center", x: 0, y: 0, angle: null, depth: 0 });
    for (const branch of forest) {
      const span = (2 * Math.PI * branch.weight) / totalWeight;
      place(branch, cursor, span, 1, { x: 0, y: 0, radius: 0, angle: 0, ids: [] });
      cursor += span;
    }
  } else if (forest[0]) place(forest[0], cursor, 2 * Math.PI, 0, null);

  return {
    nodes,
    links,
    rings: [...rings].map(([depth, value]) => ({ depth, ...value })).sort((a, b) => a.depth - b.depth),
    radius: height * ring,
    virtualCenter,
  };
}
