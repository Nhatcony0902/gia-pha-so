import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { notificationCategory } from "../index.js";

describe("notificationCategory", () => {
  it("xếp nhóm theo tiền tố của type", () => {
    assert.equal(notificationCategory("ACCOUNT_PASSWORD_CHANGED"), "ACCOUNT");
    assert.equal(notificationCategory("FAMILY_TREE_DELETED"), "FAMILY_TREE");
    assert.equal(notificationCategory("EVENT_CANCELED"), "EVENT");
    assert.equal(notificationCategory("SYSTEM"), "SYSTEM");
  });

  it("thông báo khóa, mở khóa gia phả và nhắc sinh nhật, ngày giỗ thuộc nhóm Gia phả", () => {
    for (const type of [
      "TREE_SUSPENDED",
      "TREE_RESTORED",
      "PERSON_BIRTHDAY",
      "PERSON_BIRTHDAY_SELF",
      "PERSON_DEATH_ANNIVERSARY",
    ])
      assert.equal(notificationCategory(type), "FAMILY_TREE", type);
  });

  it("lời mời sự kiện được chấp nhận thuộc nhóm Sự kiện", () => {
    assert.equal(notificationCategory("EVENT_INVITATION_ACCEPTED"), "EVENT");
  });

  it("kết quả duyệt thay đổi và yêu cầu truy cập thuộc nhóm Gia phả", () => {
    assert.equal(notificationCategory("FAMILY_TREE_CHANGE_DECIDED"), "FAMILY_TREE");
    assert.equal(notificationCategory("FAMILY_TREE_ACCESS_REQUEST_DECIDED"), "FAMILY_TREE");
  });

  it("type không khớp tiền tố nào thì về nhóm Hệ thống", () => {
    for (const type of ["FOO_BAR", "", "account_password_changed", "EVENTS"])
      assert.equal(notificationCategory(type), "SYSTEM", type);
  });
});
