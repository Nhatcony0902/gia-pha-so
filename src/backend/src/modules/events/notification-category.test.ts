import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { notificationCategory } from "@family-tree/shared-types/notifications";

describe("notificationCategory", () => {
  it("xếp nhóm theo tiền tố của type", () => {
    assert.equal(notificationCategory("ACCOUNT_PASSWORD_CHANGED"), "ACCOUNT");
    assert.equal(notificationCategory("FAMILY_TREE_DELETED"), "FAMILY_TREE");
    assert.equal(notificationCategory("EVENT_CANCELED"), "EVENT");
    assert.equal(notificationCategory("SYSTEM"), "SYSTEM");
  });

  it("thông báo khóa, mở khóa, gỡ công khai gia phả và nhắc sinh nhật, ngày giỗ thuộc nhóm Gia phả", () => {
    for (const type of [
      "TREE_SUSPENDED",
      "TREE_RESTORED",
      "TREE_UNPUBLISHED",
      "PERSON_BIRTHDAY",
      "PERSON_BIRTHDAY_SELF",
      "PERSON_DEATH_ANNIVERSARY",
    ])
      assert.equal(notificationCategory(type), "FAMILY_TREE", type);
  });
});
