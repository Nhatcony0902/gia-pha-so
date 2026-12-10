import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TreeChangeEntry } from "@family-tree/shared-types";
import { actorLine, changeTitle, fieldChanges, groupByBatch } from "../describe";

const entry = (overrides: Partial<TreeChangeEntry>): TreeChangeEntry => ({
  id: "c1",
  batchId: "b1",
  kind: "PERSON_UPDATED",
  source: "DIRECT",
  entityType: "PERSON",
  entityId: "p-hoa",
  entityLabel: "#12 Lê Thị Hoa",
  personIds: ["p-hoa"],
  actor: { id: "u-a", name: "Lê Văn An", role: "MEMBER", code: null },
  approvedBy: null,
  before: null,
  after: null,
  privateFields: [],
  names: { "p-hoa": "#12 Lê Thị Hoa", "p-tho": "#3 Lê Đình Thọ", "p-lan": "#4 Nguyễn Thị Lan" },
  details: null,
  note: null,
  createdAt: "2026-12-01T03:00:00.000Z",
  ...overrides,
});

describe("lịch sử: câu mô tả", () => {
  it("thêm người kèm quan hệ", () => {
    const text = changeTitle(
      entry({
        kind: "PERSON_CREATED",
        details: { relation: { kind: "CHILD", anchorPersonId: "p-tho", otherParentId: "p-lan" } },
      }),
    );
    assert.equal(text, "Thêm #12 Lê Thị Hoa làm con của #3 Lê Đình Thọ và #4 Nguyễn Thị Lan");
  });

  it("thêm và xóa quan hệ", () => {
    assert.equal(
      changeTitle(
        entry({
          kind: "RELATIONSHIP_CREATED",
          entityType: "RELATIONSHIP",
          after: { type: "PARENT_CHILD", fromPersonId: "p-tho", toPersonId: "p-hoa" },
        }),
      ),
      "Thêm quan hệ bố/mẹ – con: #3 Lê Đình Thọ là bố/mẹ của #12 Lê Thị Hoa",
    );
    assert.equal(
      changeTitle(
        entry({
          kind: "RELATIONSHIP_DELETED",
          entityType: "RELATIONSHIP",
          before: { type: "SPOUSE", fromPersonId: "p-lan", toPersonId: "p-tho" },
        }),
      ),
      "Xóa quan hệ vợ chồng: #4 Nguyễn Thị Lan và #3 Lê Đình Thọ",
    );
  });

  it("liên kết tài khoản ghi kèm email", () => {
    assert.equal(
      changeTitle(entry({ kind: "ACCOUNT_LINKED", details: { account: { email: "hoa@example.com" } } })),
      "Tài khoản hoa@example.com đã liên kết với hồ sơ #12 Lê Thị Hoa",
    );
  });

  it("dòng trước → sau, trường Riêng tư không có giá trị", () => {
    const lines = fieldChanges(
      entry({
        before: { birthPlace: "Hà Nội", birthDate: { year: 1970, month: 3, day: null }, isDeceased: false },
        after: { birthPlace: "Nam Định", birthDate: { year: 1971, month: null, day: null }, isDeceased: true },
        privateFields: ["phone"],
      }),
    );
    assert.deepEqual(
      lines.map((line) => [line.label, line.before, line.after, line.hidden]),
      [
        ["Nơi sinh", "Hà Nội", "Nam Định", false],
        ["Ngày sinh", "03/1970", "1971", false],
        ["Trạng thái", "Còn sống", "Đã mất", false],
        ["Số điện thoại", null, null, true],
      ],
    );
  });

  it("quan hệ: tên người thay cho id, giá trị trống ghi rõ", () => {
    const lines = fieldChanges(
      entry({
        kind: "RELATIONSHIP_UPDATED",
        entityType: "RELATIONSHIP",
        before: { toPersonId: "p-hoa", birthOrder: null },
        after: { toPersonId: "p-lan", birthOrder: 2 },
      }),
    );
    assert.deepEqual(
      lines.map((line) => [line.before, line.after]),
      [
        ["#12 Lê Thị Hoa", "#4 Nguyễn Thị Lan"],
        ["(trống)", "2"],
      ],
    );
  });

  it("ai làm: qua duyệt thì ghi rõ trưởng họ đã duyệt thay đổi của ai", () => {
    assert.equal(actorLine(entry({})), "Lê Văn An đã thay đổi");
    assert.equal(
      actorLine(
        entry({
          actor: { id: "u-a", name: "Lê Văn An", role: "MEMBER", code: 7 },
          approvedBy: { id: "u-owner", name: "Lê Đình Khang", code: 1 },
          source: "APPROVED",
        }),
      ),
      "Trưởng họ #1 Lê Đình Khang đã duyệt thay đổi của #7 Lê Văn An",
    );
  });

  it("gom theo lô, trong lô theo thứ tự đã làm", () => {
    const batches = groupByBatch([
      entry({ id: "c3", batchId: "b2" }),
      entry({ id: "c2", batchId: "b1" }),
      entry({ id: "c1", batchId: "b1" }),
    ]);
    assert.deepEqual(
      batches.map((batch) => batch.entries.map((item) => item.id)),
      [["c3"], ["c1", "c2"]],
    );
  });
});
