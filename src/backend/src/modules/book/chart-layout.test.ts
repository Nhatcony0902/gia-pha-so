import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  layoutChart,
  planCharts,
  type ChartFamily,
  type ChartMetrics,
} from "./chart-layout.js";

const M: ChartMetrics = {
  boxWidth: 100,
  boxHeight: 50,
  coupleGap: 8,
  gapX: 10,
  gapY: 20,
  minScale: 1,
};
const WIDE = { width: 5000, height: 2000 };

/** Cây cho trước dạng { cha: [con…] }, không có vợ/chồng trừ khi khai báo trong `families`. */
const familyOf =
  (
    edges: Record<string, string[]>,
    families: Record<string, ChartFamily> = {},
  ) =>
  (id: string): ChartFamily =>
    families[id] ?? {
      partnerIds: [],
      groups: edges[id]?.length
        ? [{ partnerId: null, childIds: edges[id]! }]
        : [],
    };

/** Chuỗi 1 → 2 → … → n. */
const chain = (n: number) => {
  const edges: Record<string, string[]> = {};
  for (let i = 1; i < n; i++) edges[`p${i}`] = [`p${i + 1}`];
  return {
    edges,
    order: Array.from({ length: n }, (_, i) => `p${i + 1}`),
  };
};

describe("Sơ đồ gia phả", () => {
  it("các đời không gối nhau: hình sau bắt đầu từ hàng cuối của hình trước", () => {
    const { edges } = chain(7);
    const plans = planCharts("p1", familyOf(edges), 3, WIDE, M);
    assert.deepEqual(
      plans.map((plan) => [plan.rootId, plan.depth]),
      [
        ["p1", 3],
        ["p3", 3],
        ["p5", 3],
      ],
    );
  });

  it("chỉ người ở hàng cuối còn con cháu mới có hình riêng", () => {
    const edges = { a: ["b", "c"], b: ["d"], c: ["e"], e: ["f"] };
    const plans = planCharts("a", familyOf(edges), 3, WIDE, M);
    assert.deepEqual(
      plans.map((plan) => [plan.rootId, plan.depth]),
      [
        ["a", 3],
        ["e", 2],
      ],
    );
  });

  it("tối thiểu hai đời: mỗi người có con là một hình", () => {
    const { edges } = chain(4);
    const plans = planCharts("p1", familyOf(edges), 2, WIDE, M);
    assert.deepEqual(
      plans.map((plan) => plan.rootId),
      ["p1", "p2", "p3"],
    );
  });

  it("người ở hàng cuối còn con cháu được đánh dấu vẽ tiếp", () => {
    const { edges } = chain(4);
    const plan = planCharts("p1", familyOf(edges), 3, WIDE, M)[0]!;
    const layout = layoutChart(plan, familyOf(edges), WIDE, M);
    const p3 = layout.blocks.find((block) => block.id === "p3")!;
    assert.equal(p3.continues, true);
    assert.equal(
      layout.blocks.some((block) => block.id === "p4"),
      false,
    );
  });

  it("quá rộng thì chia các con của người đứng đầu ra nhiều phần", () => {
    const kids = Array.from({ length: 12 }, (_, i) => `c${i}`);
    const edges = { root: kids };
    const narrow = { width: 500, height: 400 };
    const plans = planCharts("root", familyOf(edges), 3, narrow, M);
    assert.equal(plans.length > 1, true);
    assert.deepEqual(
      plans.flatMap((plan) => plan.childIds),
      kids,
    );
    for (const plan of plans)
      assert.ok(
        layoutChart(plan, familyOf(edges), narrow, M).scale >= M.minScale,
      );
  });

  it("vẽ vợ/chồng cùng hàng, con của từng người nối từ ô người đó", () => {
    const families: Record<string, ChartFamily> = {
      a: {
        partnerIds: ["w1", "w2"],
        groups: [
          { partnerId: "w1", childIds: ["b"] },
          { partnerId: "w2", childIds: ["c"] },
        ],
      },
      b: { partnerIds: ["h"], groups: [] },
    };
    const family = familyOf({}, families);
    const plan = planCharts("a", family, 3, WIDE, M)[0]!;
    const layout = layoutChart(plan, family, WIDE, M);
    const a = layout.blocks.find((block) => block.id === "a")!;
    assert.deepEqual(
      a.partners.map((partner) => partner.x - a.x),
      [M.boxWidth + M.coupleGap, 2 * (M.boxWidth + M.coupleGap)],
    );
    const w2 = a.partners[1]!;
    const linkW2 = layout.links.find((link) => link.partnerId === "w2")!;
    assert.equal(linkW2.anchorX, w2.x + M.boxWidth / 2);
    assert.equal(linkW2.anchorY, a.y + M.boxHeight);
    // Con của w1 nằm bên trái con của w2.
    const [b, c] = ["b", "c"].map((id) =>
      layout.blocks.find((block) => block.id === id)!,
    );
    assert.ok(b!.x < c!.x);
    // Một vợ/chồng: nối từ giữa đường hôn nhân.
    const single: Record<string, ChartFamily> = {
      x: { partnerIds: ["y"], groups: [{ partnerId: "y", childIds: ["z"] }] },
    };
    const singleLayout = layoutChart(
      { rootId: "x", depth: 2, childIds: null, part: null },
      familyOf({}, single),
      WIDE,
      M,
    );
    const x = singleLayout.blocks.find((block) => block.id === "x")!;
    assert.equal(
      singleLayout.links[0]!.anchorX,
      x.x + M.boxWidth + M.coupleGap / 2,
    );
    assert.equal(singleLayout.links[0]!.anchorY, x.y + M.boxHeight / 2);
  });
});
