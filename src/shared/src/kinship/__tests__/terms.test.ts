import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { kinshipPreset, type KinshipOverrides } from "../catalog.js";
import {
  KINSHIP_RULE_NAME_MAX_LENGTH,
  KINSHIP_TERM_MAX_LENGTH,
  capitalize,
  cleanKinshipRuleName,
  defaultKinshipTerm,
  directRelativeLabel,
  directRoleTerm,
  kinshipLabel,
  kinshipTerm,
  relationshipTypeLabel,
  validateKinshipOverrides,
  type DirectRole,
  type KinshipGender,
} from "../terms.js";

const ok = (value: KinshipOverrides) => ({ ok: true, value });
const fail = (error: string) => ({ ok: false, error });

describe("validateKinshipOverrides: kiểm tra bảng xưng hô", () => {
  it("không phải đối tượng thì báo lỗi", () => {
    for (const input of [null, undefined, "bố", 5, ["ba"]])
      assert.deepEqual(validateKinshipOverrides(input), fail("Bảng xưng hô phải là một đối tượng."));
  });

  it("quan hệ không có trong danh mục thì báo lỗi, kể cả khóa của prototype", () => {
    assert.deepEqual(validateKinshipOverrides({ FATHER: "ba", UNCLE: "chú" }), fail('Không có quan hệ "UNCLE".'));
    assert.deepEqual(validateKinshipOverrides({ toString: "x" }), fail('Không có quan hệ "toString".'));
    assert.deepEqual(
      validateKinshipOverrides(JSON.parse('{"__proto__":"x"}')),
      fail('Không có quan hệ "__proto__".'),
    );
  });

  it("từ gọi không phải chữ thì báo lỗi theo mô tả quan hệ", () => {
    assert.deepEqual(validateKinshipOverrides({ FATHER: 5 }), fail("Từ gọi của Bố phải là chữ."));
    assert.deepEqual(
      validateKinshipOverrides({ FATHER_YOUNGER_BROTHER: { term: "chú" } }),
      fail("Từ gọi của Em trai của bố phải là chữ."),
    );
  });

  it("null, undefined, chuỗi rỗng hoặc chỉ có khoảng trắng thì bỏ qua", () => {
    assert.deepEqual(
      validateKinshipOverrides({ FATHER: null, MOTHER: undefined, SON: "", DAUGHTER: "   \u200b " }),
      ok({}),
    );
  });

  it("bỏ ký tự vô hình, ký tự điều khiển, gộp khoảng trắng và chuẩn hóa NFC", () => {
    assert.deepEqual(
      validateKinshipOverrides({
        FATHER: "b\u200ba\u200d",
        MOTHER: "\u202em\u0007a\u0301\u0000",
        GREAT_GRANDFATHER: "  ông \t\n  cố \u2060",
        STEPFATHER: "ba\u2028 dượng",
      }),
      ok({ FATHER: "ba", MOTHER: "má", GREAT_GRANDFATHER: "ông cố", STEPFATHER: "ba dượng" }),
    );
  });

  it(`từ gọi dài quá ${KINSHIP_TERM_MAX_LENGTH} ký tự sau khi làm sạch thì báo lỗi`, () => {
    const max = "a".repeat(KINSHIP_TERM_MAX_LENGTH);
    assert.deepEqual(validateKinshipOverrides({ FATHER: max }), ok({ FATHER: max }));
    assert.deepEqual(
      validateKinshipOverrides({ FATHER: `${max}\u200b\u200b ` }),
      ok({ FATHER: max }),
    );
    assert.deepEqual(
      validateKinshipOverrides({ FATHER: "a\u0301".repeat(KINSHIP_TERM_MAX_LENGTH) }),
      ok({ FATHER: "á".repeat(KINSHIP_TERM_MAX_LENGTH) }),
    );
    assert.deepEqual(
      validateKinshipOverrides({ FATHER: `${max}a` }),
      fail(`Từ gọi của Bố dài quá ${KINSHIP_TERM_MAX_LENGTH} ký tự.`),
    );
  });

  it("từ gọi trùng mặc định thì bỏ, kể cả khi chỉ khác dạng Unicode hay khoảng trắng", () => {
    assert.deepEqual(
      validateKinshipOverrides({
        FATHER: "bố",
        MOTHER: " me\u0323 ",
        FATHER_YOUNGER_BROTHER: "chú",
        SON: "cu",
      }),
      ok({ SON: "cu" }),
    );
  });

  it("bộ Ba / má có sẵn hợp lệ và giữ nguyên", () => {
    const overrides = kinshipPreset("BA_MA").overrides;
    assert.deepEqual(validateKinshipOverrides(overrides), ok({ ...overrides }));
  });
});

describe("cleanKinshipRuleName: tên bộ xưng hô", () => {
  it("không phải chữ hoặc rỗng sau khi làm sạch thì trả null", () => {
    for (const input of [null, undefined, 5, {}, "", "   ", "\u200b\u202e"])
      assert.equal(cleanKinshipRuleName(input), null);
  });

  it("làm sạch khoảng trắng và ký tự vô hình", () => {
    assert.equal(cleanKinshipRuleName("  Nhà \u200b nội  \n"), "Nhà nội");
    assert.equal(cleanKinshipRuleName("Ba ma\u0301"), "Ba má");
  });

  it(`tối đa ${KINSHIP_RULE_NAME_MAX_LENGTH} ký tự sau khi làm sạch`, () => {
    const max = "x".repeat(KINSHIP_RULE_NAME_MAX_LENGTH);
    assert.equal(cleanKinshipRuleName(max), max);
    assert.equal(cleanKinshipRuleName(` ${max}\u200b `), max);
    assert.equal(cleanKinshipRuleName(`${max}x`), null);
  });
});

describe("kinshipTerm và kinshipLabel", () => {
  it("dùng từ gọi riêng nếu có, không thì lấy mặc định", () => {
    assert.equal(defaultKinshipTerm("FATHER_YOUNGER_BROTHER_WIFE"), "thím");
    assert.equal(kinshipTerm({}, "MOTHER_YOUNGER_SISTER"), "dì");
    assert.equal(kinshipTerm({ FATHER: "ba" }, "FATHER"), "ba");
  });

  it("gộp các từ gọi trùng nhau và giữ thứ tự", () => {
    assert.equal(kinshipLabel({}, ["FATHER_OLDER_BROTHER", "FATHER_OLDER_SISTER"]), "bác");
    assert.equal(kinshipLabel({}, ["GREAT_GRANDFATHER", "GREAT_GRANDMOTHER"]), "cụ");
    assert.equal(kinshipLabel({}, ["COUSIN_YOUNGER_MALE", "COUSIN_YOUNGER_FEMALE"]), "em họ");
    assert.equal(kinshipLabel({}, ["FATHER", "MOTHER"]), "bố/mẹ");
    assert.equal(kinshipLabel({}, ["MOTHER", "FATHER"]), "mẹ/bố");
    assert.equal(kinshipLabel({}, []), "");
  });

  it("từ gọi riêng làm hai từ mặc định trùng nhau thành khác nhau và ngược lại", () => {
    assert.equal(
      kinshipLabel({ FATHER_OLDER_SISTER: "cô" }, ["FATHER_OLDER_BROTHER", "FATHER_OLDER_SISTER"]),
      "bác/cô",
    );
    assert.equal(kinshipLabel({ FATHER: "thầy", MOTHER: "thầy" }, ["FATHER", "MOTHER"]), "thầy");
  });
});

describe("directRoleTerm: bố mẹ, con, vợ chồng theo giới tính", () => {
  const cases: Array<[DirectRole, KinshipGender, string]> = [
    ["PARENT", "MALE", "bố"],
    ["PARENT", "FEMALE", "mẹ"],
    ["PARENT", "OTHER", "phụ huynh"],
    ["PARENT", "UNKNOWN", "bố/mẹ"],
    ["CHILD", "MALE", "con trai"],
    ["CHILD", "FEMALE", "con gái"],
    ["CHILD", "OTHER", "con"],
    ["CHILD", "UNKNOWN", "con"],
    ["SPOUSE", "MALE", "chồng"],
    ["SPOUSE", "FEMALE", "vợ"],
    ["SPOUSE", "OTHER", "bạn đời"],
    ["SPOUSE", "UNKNOWN", "chồng/vợ"],
  ];
  for (const [role, gender, expected] of cases)
    it(`${role} ${gender} → ${expected}`, () => {
      assert.equal(directRoleTerm({}, role, gender), expected);
    });

  it("áp dụng từ gọi riêng và gộp khi trùng", () => {
    const baMa = kinshipPreset("BA_MA").overrides;
    assert.equal(directRoleTerm(baMa, "PARENT", "MALE"), "ba");
    assert.equal(directRoleTerm(baMa, "PARENT", "UNKNOWN"), "ba/má");
    assert.equal(directRoleTerm({ SON: "cu", DAUGHTER: "cu" }, "CHILD", "MALE"), "cu");
    assert.equal(directRoleTerm({ SON: "cu", DAUGHTER: "cu" }, "CHILD", "UNKNOWN"), "con");
    assert.equal(directRoleTerm({ HUSBAND: "mình", WIFE: "mình" }, "SPOUSE", "UNKNOWN"), "mình");
    assert.equal(directRoleTerm({ HUSBAND: "mình" }, "SPOUSE", "OTHER"), "bạn đời");
  });
});

describe("directRelativeLabel: nhãn người thân trực tiếp", () => {
  const Role = (role: DirectRole, gender: KinshipGender) => directRoleTerm({}, role, gender);

  it("vợ chồng chưa kết hôn thì là Bạn đời, không gọi Role", () => {
    const throwing = () => {
      throw new Error("không được gọi");
    };
    assert.equal(directRelativeLabel(throwing, "SPOUSE", "MALE", null, "UNMARRIED"), "Bạn đời");
    assert.equal(directRelativeLabel(throwing, "SPOUSE", "UNKNOWN", undefined, "UNMARRIED"), "Bạn đời");
  });

  it("ly hôn thêm cũ, ly thân thêm · ly thân, đang kết hôn giữ nguyên", () => {
    assert.equal(directRelativeLabel(Role, "SPOUSE", "FEMALE", null, "DIVORCED"), "vợ cũ");
    assert.equal(directRelativeLabel(Role, "SPOUSE", "MALE", null, "DIVORCED"), "chồng cũ");
    assert.equal(directRelativeLabel(Role, "SPOUSE", "MALE", null, "SEPARATED"), "chồng · ly thân");
    assert.equal(directRelativeLabel(Role, "SPOUSE", "MALE", null, "MARRIED"), "chồng");
    assert.equal(directRelativeLabel(Role, "SPOUSE", "FEMALE"), "vợ");
  });

  it("bố mẹ nuôi thêm nuôi, bố mẹ đẻ giữ nguyên", () => {
    assert.equal(directRelativeLabel(Role, "PARENT", "MALE", "ADOPTIVE"), "bố nuôi");
    assert.equal(directRelativeLabel(Role, "PARENT", "FEMALE", "ADOPTIVE"), "mẹ nuôi");
    assert.equal(directRelativeLabel(Role, "PARENT", "UNKNOWN", "ADOPTIVE"), "bố/mẹ nuôi");
    assert.equal(directRelativeLabel(Role, "PARENT", "MALE", "BIOLOGICAL"), "bố");
    assert.equal(directRelativeLabel(Role, "PARENT", "MALE", null), "bố");
  });

  it("nuôi chỉ áp dụng cho bố mẹ, tình trạng hôn nhân chỉ áp dụng cho vợ chồng", () => {
    assert.equal(directRelativeLabel(Role, "CHILD", "MALE", "ADOPTIVE"), "con trai");
    assert.equal(directRelativeLabel(Role, "SPOUSE", "MALE", "ADOPTIVE"), "chồng");
    assert.equal(directRelativeLabel(Role, "PARENT", "FEMALE", null, "DIVORCED"), "mẹ");
    assert.equal(directRelativeLabel(Role, "CHILD", "FEMALE", null, "UNMARRIED"), "con gái");
  });
});

describe("relationshipTypeLabel và capitalize", () => {
  it("nhãn loại quan hệ theo bộ xưng hô", () => {
    assert.equal(relationshipTypeLabel({}, "PARENT_CHILD"), "Bố/mẹ – con");
    assert.equal(relationshipTypeLabel({}, "SPOUSE"), "Vợ chồng");
    assert.equal(relationshipTypeLabel(kinshipPreset("BA_MA").overrides, "PARENT_CHILD"), "Ba/má – con");
  });

  it("viết hoa chữ đầu, chuỗi rỗng giữ nguyên", () => {
    assert.equal(capitalize("ông nội"), "Ông nội");
    assert.equal(capitalize("đ"), "Đ");
    assert.equal(capitalize(""), "");
  });
});
