import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TreeChangeEntry } from "@family-tree/shared-types";
import {
  actorLine,
  changeTitle,
  changeTitleParts,
  fieldChanges,
  formatChangeValue,
  groupByBatch,
} from "../describe";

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

describe("lịch sử: xóa người và gỡ liên kết", () => {
  const deleted = (details: TreeChangeEntry["details"]) => entry({ kind: "PERSON_DELETED", details });

  it("xóa kèm người bị tách ra: biết tên hết thì liệt kê từng người", () => {
    const item = deleted({ removedWith: ["p-tho", "p-lan"] });
    assert.equal(changeTitle(item), "Xóa #12 Lê Thị Hoa cùng 2 người bị tách ra: #3 Lê Đình Thọ, #4 Nguyễn Thị Lan");
    assert.deepEqual(changeTitleParts(item), [
      "Xóa ",
      { label: "#12 Lê Thị Hoa", personId: "p-hoa" },
      " cùng 2 người bị tách ra: ",
      { label: "#3 Lê Đình Thọ", personId: "p-tho" },
      ", ",
      { label: "#4 Nguyễn Thị Lan", personId: "p-lan" },
    ]);
  });

  it("xóa kèm người bị tách ra: có người không rõ tên thì chỉ ghi số người", () => {
    assert.equal(changeTitle(deleted({ removedWith: ["p-tho", "p-khong-ro"] })), "Xóa #12 Lê Thị Hoa cùng 2 người bị tách ra");
  });

  it("bị xóa cùng người khác, hoặc không kèm ai, thì chỉ ghi Xóa", () => {
    assert.equal(changeTitle(deleted({ removedWithOther: true, removedWith: ["p-tho"] })), "Xóa #12 Lê Thị Hoa");
    assert.equal(changeTitle(deleted({ removedWith: [] })), "Xóa #12 Lê Thị Hoa");
    assert.equal(changeTitle(deleted(null)), "Xóa #12 Lê Thị Hoa");
  });

  it("gỡ liên kết tài khoản, có hoặc không có email", () => {
    assert.equal(
      changeTitle(entry({ kind: "ACCOUNT_UNLINKED", details: { account: { email: "hoa@example.com" } } })),
      "Gỡ liên kết tài khoản hoa@example.com khỏi hồ sơ #12 Lê Thị Hoa",
    );
    assert.equal(
      changeTitle(entry({ kind: "ACCOUNT_UNLINKED", details: { account: { email: null } } })),
      "Gỡ liên kết tài khoản khỏi hồ sơ #12 Lê Thị Hoa",
    );
  });
});

describe("lịch sử: dòng người làm khi nhập từ tài liệu", () => {
  it("nguồn AI_IMPORT ghi là đã nhập từ tài liệu", () => {
    assert.equal(actorLine(entry({ source: "AI_IMPORT" })), "Lê Văn An đã nhập từ tài liệu");
    assert.equal(
      actorLine(entry({ source: "AI_IMPORT", actor: { id: "u-a", name: "Lê Văn An", role: "MEMBER", code: 7 } })),
      "#7 Lê Văn An đã nhập từ tài liệu",
    );
  });
});

describe("formatChangeValue", () => {
  it("giới tính có nhãn, mã lạ giữ nguyên", () => {
    assert.equal(formatChangeValue("gender", "MALE"), "Nam");
    assert.equal(formatChangeValue("gender", "FEMALE"), "Nữ");
    assert.equal(formatChangeValue("gender", "OTHER"), "Khác");
    assert.equal(formatChangeValue("gender", "UNKNOWN"), "UNKNOWN");
  });

  it("ngày mất: âm lịch ghi rõ nhuận, dương lịch như ngày thường", () => {
    assert.equal(
      formatChangeValue("deathDate", { calendar: "LUNAR", date: { year: 2001, month: 3, day: 5 }, leap: true }),
      "05/03 nhuận/2001 âm lịch",
    );
    assert.equal(
      formatChangeValue("deathDate", { calendar: "LUNAR", date: { year: 2001, month: null, day: null }, leap: false }),
      "2001 âm lịch",
    );
    assert.equal(
      formatChangeValue("deathDate", { calendar: "SOLAR", date: { year: 2001, month: 3, day: 5 }, leap: false }),
      "05/03/2001",
    );
    assert.equal(formatChangeValue("deathDate", null), "(trống)");
  });

  it("bố/mẹ nuôi hay ruột", () => {
    assert.equal(formatChangeValue("parentKind", "ADOPTIVE"), "Nuôi");
    assert.equal(formatChangeValue("parentKind", "BIOLOGICAL"), "Ruột");
  });

  it("id người: có tên thì hiện tên, không còn trong gia phả thì ghi rõ", () => {
    const names = { "p-tho": "#3 Lê Đình Thọ" };
    assert.equal(formatChangeValue("fromPersonId", "p-tho", names), "#3 Lê Đình Thọ");
    assert.equal(formatChangeValue("toPersonId", "p-da-xoa", names), "Người không còn trong gia phả");
    assert.equal(formatChangeValue("toPersonId", "p-tho"), "Người không còn trong gia phả");
  });

  it("giá trị trống ghi (trống) cho mọi trường", () => {
    assert.equal(formatChangeValue("gender", null), "(trống)");
    assert.equal(formatChangeValue("birthPlace", ""), "(trống)");
    assert.equal(formatChangeValue("parentKind", undefined), "(trống)");
  });
});
