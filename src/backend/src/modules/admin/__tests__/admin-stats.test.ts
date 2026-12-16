import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  answersByBucket,
  assetsByKind,
  countByDay,
  firstDayStart,
  lastDays,
  rate,
  trendBuckets,
  utcDay,
  valuesByBucket,
} from "../admin-stats.js";

describe("admin-stats", () => {
  const now = new Date("2026-12-01T23:30:00.000Z");

  it("lastDays: đủ số ngày, cũ đến mới, kết thúc ở hôm nay theo UTC", () => {
    const days = lastDays(now, 30);
    assert.equal(days.length, 30);
    assert.equal(days[0], "2026-11-02");
    assert.equal(days.at(-1), "2026-12-01");
    assert.equal(new Set(days).size, 30);
  });

  it("lastDays qua ranh giới tháng và năm", () => {
    assert.deepEqual(lastDays(new Date("2027-01-01T00:10:00Z"), 3), [
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
  });

  it("firstDayStart là 00:00 UTC của ngày đầu tiên", () => {
    assert.equal(firstDayStart(now, 30).toISOString(), "2026-11-02T00:00:00.000Z");
  });

  it("countByDay: cộng dồn, ngày trống là 0, bỏ ngày ngoài dãy", () => {
    const days = ["2026-11-29", "2026-11-30", "2026-12-01"];
    assert.deepEqual(
      countByDay(days, [
        { day: "2026-11-29", count: 2 },
        { day: "2026-12-01", count: 1 },
        { day: "2026-12-01", count: 4 },
        { day: "2026-10-01", count: 9 },
      ]),
      [
        { day: "2026-11-29", count: 2 },
        { day: "2026-11-30", count: 0 },
        { day: "2026-12-01", count: 5 },
      ],
    );
  });

  it("utcDay dùng UTC, không theo giờ máy", () => {
    assert.equal(utcDay(new Date("2026-12-01T23:59:59.999Z")), "2026-12-01");
  });
});

describe("trendBuckets: các mốc biểu đồ theo giờ Việt Nam", () => {
  const keys = (result: ReturnType<typeof trendBuckets>) => result.buckets.map((bucket) => bucket.key);
  const labels = (result: ReturnType<typeof trendBuckets>) => result.buckets.map((bucket) => bucket.label);

  it("7d: 17:30 UTC đã là sang ngày mới ở Việt Nam, nhãn ngày/tháng", () => {
    const result = trendBuckets("7d", new Date("2026-12-01T17:30:00.000Z"));
    assert.equal(result.unit, "day");
    assert.deepEqual(keys(result), [
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
    assert.deepEqual(labels(result), ["26/11", "27/11", "28/11", "29/11", "30/11", "01/12", "02/12"]);
    assert.equal(result.since.toISOString(), "2026-11-25T17:00:00.000Z");
  });

  it("7d: 16:59 UTC vẫn là ngày cũ ở Việt Nam", () => {
    const result = trendBuckets("7d", new Date("2026-12-01T16:59:59.999Z"));
    assert.equal(keys(result).at(-1), "2026-12-01");
    assert.equal(result.since.toISOString(), "2026-11-24T17:00:00.000Z");
  });

  it("30d: đủ 30 ngày liền nhau", () => {
    const result = trendBuckets("30d", new Date("2026-12-01T03:00:00.000Z"));
    assert.equal(result.buckets.length, 30);
    assert.equal(keys(result)[0], "2026-11-02");
    assert.equal(keys(result).at(-1), "2026-12-01");
  });

  it("3m: 13 tuần, mỗi tuần bắt đầu từ thứ Hai", () => {
    const result = trendBuckets("3m", new Date("2026-12-02T05:00:00.000Z"));
    assert.equal(result.unit, "week");
    assert.equal(result.buckets.length, 13);
    assert.equal(keys(result)[0], "2026-09-07");
    assert.equal(keys(result).at(-1), "2026-11-30");
    assert.equal(labels(result)[0], "07/09");
    assert.equal(labels(result).at(-1), "30/11");
    for (const key of keys(result)) assert.equal(new Date(`${key}T00:00:00Z`).getUTCDay(), 1);
    assert.equal(result.since.toISOString(), "2026-09-06T17:00:00.000Z");
  });

  it("3m: tối Chủ nhật giờ Việt Nam vẫn thuộc tuần cũ, 0 giờ thứ Hai sang tuần mới", () => {
    assert.equal(keys(trendBuckets("3m", new Date("2026-12-06T16:30:00.000Z"))).at(-1), "2026-11-30");
    assert.equal(keys(trendBuckets("3m", new Date("2026-12-06T17:00:00.000Z"))).at(-1), "2026-12-07");
  });

  it("12m: 12 tháng, nhãn tháng/năm", () => {
    const result = trendBuckets("12m", new Date("2026-12-02T05:00:00.000Z"));
    assert.equal(result.unit, "month");
    assert.equal(result.buckets.length, 12);
    assert.equal(keys(result)[0], "2026-01-01");
    assert.equal(keys(result).at(-1), "2026-12-01");
    assert.equal(labels(result)[0], "01/2026");
    assert.equal(labels(result).at(-1), "12/2026");
    assert.equal(result.since.toISOString(), "2025-12-31T17:00:00.000Z");
  });

  it("12m: đêm giao thừa 17:30 UTC đã sang năm mới ở Việt Nam", () => {
    const result = trendBuckets("12m", new Date("2026-12-31T17:30:00.000Z"));
    assert.equal(keys(result)[0], "2026-02-01");
    assert.equal(keys(result).at(-1), "2027-01-01");
    assert.equal(labels(result).at(-1), "01/2027");
  });

  it("all: theo năm, từ năm của dữ liệu sớm nhất", () => {
    const result = trendBuckets("all", new Date("2026-12-02T05:00:00.000Z"), new Date("2023-05-05T00:00:00.000Z"));
    assert.equal(result.unit, "year");
    assert.deepEqual(keys(result), ["2023-01-01", "2024-01-01", "2025-01-01", "2026-01-01"]);
    assert.deepEqual(labels(result), ["2023", "2024", "2025", "2026"]);
    assert.equal(result.since.toISOString(), "2022-12-31T17:00:00.000Z");
  });

  it("all: dữ liệu sớm nhất lúc 18:00 UTC ngày 31/12 tính là năm sau; không có thì chỉ năm nay", () => {
    const now = new Date("2026-12-02T05:00:00.000Z");
    assert.equal(keys(trendBuckets("all", now, new Date("2022-12-31T18:00:00.000Z")))[0], "2023-01-01");
    assert.deepEqual(keys(trendBuckets("all", now)), ["2026-01-01"]);
    assert.deepEqual(keys(trendBuckets("all", now, null)), ["2026-01-01"]);
  });
});

describe("cộng số liệu theo mốc", () => {
  const keys = ["2026-11-30", "2026-12-01", "2026-12-02"];

  it("valuesByBucket: cộng dồn, mốc trống là 0, bỏ mốc ngoài dãy", () => {
    assert.deepEqual(
      valuesByBucket(keys, [
        { key: "2026-11-30", value: 2 },
        { key: "2026-12-02", value: 1 },
        { key: "2026-12-02", value: 3 },
        { key: "2026-10-01", value: 9 },
      ]),
      [2, 0, 4],
    );
    assert.deepEqual(valuesByBucket([], [{ key: "2026-11-30", value: 2 }]), []);
  });

  it("answersByBucket: chia lỗi, dừng giữa chừng và còn lại là xong", () => {
    assert.deepEqual(
      answersByBucket(keys, [
        { key: "2026-11-30", status: "DONE", value: 5 },
        { key: "2026-11-30", status: "ERROR", value: 1 },
        { key: "2026-11-30", status: "STOPPED", value: 2 },
        { key: "2026-12-02", status: "STREAMING", value: 4 },
        { key: "2026-12-02", status: "ERROR", value: 3 },
        { key: "2026-01-01", status: "ERROR", value: 9 },
      ]),
      [
        { done: 5, error: 1, stopped: 2 },
        { done: 0, error: 0, stopped: 0 },
        { done: 4, error: 3, stopped: 0 },
      ],
    );
  });

  it("assetsByKind: đủ bốn loại theo thứ tự, loại thiếu là 0, liên kết không tính dung lượng", () => {
    assert.deepEqual(
      assetsByKind([
        { kind: "LINK", count: 3, bytes: 999 },
        { kind: "IMAGE", count: 2, bytes: 100 },
      ]),
      [
        { kind: "IMAGE", count: 2, bytes: 100 },
        { kind: "VIDEO", count: 0, bytes: 0 },
        { kind: "DOCUMENT", count: 0, bytes: 0 },
        { kind: "LINK", count: 3, bytes: 0 },
      ],
    );
    assert.deepEqual(
      assetsByKind([]).map((row) => [row.kind, row.count, row.bytes]),
      [
        ["IMAGE", 0, 0],
        ["VIDEO", 0, 0],
        ["DOCUMENT", 0, 0],
        ["LINK", 0, 0],
      ],
    );
  });

  it("rate: tổng bằng 0 thì null, còn lại là tỉ lệ", () => {
    assert.equal(rate(0, 0), null);
    assert.equal(rate(3, 0), null);
    assert.equal(rate(0, 5), 0);
    assert.equal(rate(1, 4), 0.25);
  });
});
