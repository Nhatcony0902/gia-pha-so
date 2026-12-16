import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  profileDiff,
  publicProfile,
  redactChangeValues,
  relationshipDiff,
  relationshipSnapshot,
} from "../diff.js";

const profile = (extra: Record<string, unknown> = {}) => ({
  fullName: "Lê Đình Thọ",
  gender: "MALE",
  birthDate: { year: 1950, month: null, day: null },
  birthPlace: "Hà Nội",
  phone: "0912345678",
  address: "Số 1 phố Huế",
  addressLocation: { latitude: 21, longitude: 105 },
  avatarPublicId: "abc",
  privateFields: ["phone", "address"],
  ...extra,
});

describe("lịch sử: giá trị trước và sau", () => {
  it("hồ sơ lúc tạo: không lưu giá trị trường Riêng tư, chỉ ghi tên", () => {
    const { values, privateFields } = publicProfile(profile());
    assert.equal(values.phone, undefined);
    assert.equal(values.address, undefined);
    assert.equal(values.addressLocation, undefined);
    assert.equal(values.avatarPublicId, undefined);
    assert.equal(values.birthPlace, "Hà Nội");
    assert.deepEqual(privateFields.sort(), ["address", "addressLocation", "phone"]);
  });

  it("sửa hồ sơ: chỉ các trường đã đổi; trường Riêng tư chỉ có tên", () => {
    const diff = profileDiff(profile(), profile({ birthPlace: "Nam Định", phone: "0987654321" }));
    assert.deepEqual(diff, {
      before: { birthPlace: "Hà Nội" },
      after: { birthPlace: "Nam Định" },
      privateFields: ["phone"],
    });
  });

  it("trường vừa chuyển sang Riêng tư cũng không lưu giá trị", () => {
    const diff = profileDiff(
      profile(),
      profile({ birthPlace: "Nam Định", privateFields: ["phone", "address", "birthPlace"] }),
    );
    assert.deepEqual(diff?.after, { privateFields: ["phone", "address", "birthPlace"] });
    assert.deepEqual(diff?.privateFields, ["birthPlace"]);
  });

  it("không đổi gì thì không có bản ghi", () => {
    const same = profile();
    assert.equal(profileDiff(same, same), null);
    assert.equal(profileDiff(profile(), profile()), null);
  });

  it("chỉ đổi trường không theo dõi (avatarPublicId) thì không có bản ghi", () => {
    assert.equal(profileDiff(profile(), profile({ avatarPublicId: "khac" })), null);
  });

  it("quan hệ: chỉ thuộc tính có nghĩa với loại quan hệ", () => {
    const spouse = {
      typeCode: "SPOUSE",
      fromPersonId: "a",
      toPersonId: "b",
      parentKind: null,
      birthOrder: null,
      marriageStatus: "MARRIED",
      marriageOrder: 1,
    };
    assert.deepEqual(relationshipSnapshot(spouse), {
      type: "SPOUSE",
      fromPersonId: "a",
      toPersonId: "b",
      marriageStatus: "MARRIED",
      marriageOrder: 1,
    });
    assert.deepEqual(relationshipDiff(spouse, { ...spouse, marriageStatus: "DIVORCED" }), {
      before: { marriageStatus: "MARRIED" },
      after: { marriageStatus: "DIVORCED" },
    });
    assert.equal(relationshipDiff(spouse, { ...spouse }), null);
  });

  it("khi đọc: ẩn trường hiện đang Riêng tư với người không sửa được hồ sơ", () => {
    const values = { birthPlace: "Hà Nội", occupation: "Thầy đồ", privateFields: ["birthPlace"] };
    assert.deepEqual(redactChangeValues(values, new Set(["birthPlace"]), false), {
      values: { occupation: "Thầy đồ", privateFields: ["birthPlace"] },
      hidden: ["birthPlace"],
    });
    assert.deepEqual(redactChangeValues(values, new Set(["birthPlace"]), true).hidden, []);
  });
});
