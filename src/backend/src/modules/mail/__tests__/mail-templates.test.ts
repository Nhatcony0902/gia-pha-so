import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  accessRemovedMail,
  accessRequestDecidedMail,
  accountDeletedMail,
  adminNoticeMail,
  changeRejectedMail,
  escapeHtml,
  eventCanceledMail,
  eventInvitationMail,
  eventReminderMail,
  eventUpdatedMail,
  formatDateTime,
  passwordChangedMail,
  registrationSuccessMail,
  treeDeletedMail,
  treeInvitationMail,
  verificationCodeMail,
  webOrigin,
  webUrl,
  type MailMessage,
} from "../mail-templates.js";

const ORIGIN = "https://giapha.test";
const EVIL = `<b>"Tý" & 'Tèo'</b>`;
const EVIL_HTML = "&lt;b&gt;&quot;Tý&quot; &amp; &#39;Tèo&#39;&lt;/b&gt;";
const evil = (label: string) => `${label} ${EVIL}`;
const evilHtml = (label: string) => `${label} ${EVIL_HTML}`;
const AT = new Date("2026-12-01T17:30:00Z");
const AT_TEXT = "lúc 00:30 Thứ Tư, 2 tháng 12, 2026";
const EMAIL = "nguyen.van.an@example.com";

const assertSafe = (mail: MailMessage, labels: string[], textLabels = labels) => {
  assert.ok(mail.html.startsWith("<!doctype html>"));
  assert.ok(!mail.html.includes("<b>"), "html không được chứa thẻ do người dùng nhập");
  assert.ok(!mail.html.includes(EVIL));
  for (const label of labels)
    assert.ok(mail.html.includes(evilHtml(label)), `html phải chứa ${label} đã escape`);
  for (const label of textLabels)
    assert.ok(mail.text.includes(evil(label)), `text phải chứa ${label} nguyên bản`);
};

let savedOrigin: string | undefined;

before(() => {
  savedOrigin = process.env.WEB_ORIGIN;
  process.env.WEB_ORIGIN = ORIGIN;
});

after(() => {
  if (savedOrigin === undefined) delete process.env.WEB_ORIGIN;
  else process.env.WEB_ORIGIN = savedOrigin;
});

describe("escapeHtml", () => {
  it("escape đủ & < > \" '", () => {
    assert.equal(escapeHtml(`& < > " '`), "&amp; &lt; &gt; &quot; &#39;");
    assert.equal(escapeHtml(EVIL), EVIL_HTML);
  });

  it("giữ nguyên chữ thường và tiếng Việt, escape lại & của entity có sẵn", () => {
    assert.equal(escapeHtml("Nguyễn Văn Ân"), "Nguyễn Văn Ân");
    assert.equal(escapeHtml(""), "");
    assert.equal(escapeHtml("&amp;"), "&amp;amp;");
  });
});

describe("formatDateTime", () => {
  it("định dạng theo giờ Việt Nam, sang ngày mới khi UTC còn hôm trước", () => {
    assert.equal(formatDateTime(AT), AT_TEXT);
    const text = formatDateTime(new Date("2027-01-01T00:00:00Z"));
    assert.ok(text.includes("07:00"), text);
    assert.ok(text.includes("1 tháng 1, 2027"), text);
  });
});

describe("webUrl", () => {
  it("ghép WEB_ORIGIN với đường dẫn", () => {
    assert.equal(webOrigin(), ORIGIN);
    assert.equal(webUrl("/trees"), `${ORIGIN}/trees`);
  });
});

describe("verificationCodeMail", () => {
  const cases = [
    ["register", "VERIFY_REGISTER", "Xác thực tài khoản Gia Phả Số", "hoàn tất đăng ký"],
    ["reset", "VERIFY_RESET", "Khôi phục mật khẩu Gia Phả Số", "đặt lại mật khẩu"],
    ["delete-account", "VERIFY_ACCOUNT_DELETE", "Xác nhận xóa tài khoản Gia Phả Số", "xác nhận xóa vĩnh viễn tài khoản"],
  ] as const;
  for (const [purpose, kind, subject, action] of cases)
    it(`mục đích ${purpose}`, () => {
      const mail = verificationCodeMail({ email: EMAIL, name: evil("An"), code: "482913", purpose });
      assert.equal(mail.kind, kind);
      assert.equal(mail.to, EMAIL);
      assert.equal(mail.subject, subject);
      assert.ok(mail.text.includes("482913"));
      assert.ok(mail.text.includes(action));
      assert.ok(mail.text.includes("10 phút"));
      assert.ok(mail.html.includes(">482913</div>"));
      assertSafe(mail, ["An"]);
    });

  it("không có tên thì chào chung", () => {
    const mail = verificationCodeMail({ email: EMAIL, name: null, code: "000111", purpose: "register" });
    assert.ok(mail.text.startsWith("Xin chào, Mã xác thực"));
  });

  it("mã cũng được escape", () => {
    const mail = verificationCodeMail({ email: EMAIL, code: "<1>", purpose: "reset" });
    assert.ok(mail.html.includes("&lt;1&gt;"));
    assert.ok(!mail.html.includes("<1>"));
  });
});

describe("mẫu email tài khoản", () => {
  it("registrationSuccessMail", () => {
    const mail = registrationSuccessMail({ email: EMAIL, name: evil("An") });
    assert.equal(mail.kind, "REGISTRATION_SUCCESS");
    assert.equal(mail.to, EMAIL);
    assert.equal(mail.subject, "Đăng ký tài khoản thành công");
    assert.ok(mail.text.includes(`${ORIGIN}/trees`));
    assert.ok(mail.html.includes(`href="${ORIGIN}/trees"`));
    assertSafe(mail, ["An"]);
  });

  it("passwordChangedMail: đặt lại và đổi mật khẩu", () => {
    const reset = passwordChangedMail({ email: EMAIL, name: evil("An"), changedAt: AT });
    assert.equal(reset.kind, "PASSWORD_CHANGED");
    assert.equal(reset.subject, "Mật khẩu Gia Phả Số của bạn vừa được đổi");
    assert.ok(reset.text.includes("đã được đặt lại"));
    assert.ok(reset.text.includes(AT_TEXT));
    assert.ok(reset.text.includes("Mọi phiên đăng nhập cũ đã bị đăng xuất."));
    assert.ok(reset.html.includes(AT_TEXT));
    assert.ok(reset.html.includes(`href="${ORIGIN}/auth?mode=forgot-password"`));
    assertSafe(reset, ["An"]);

    const change = passwordChangedMail({ email: EMAIL, name: evil("An"), changedAt: AT, via: "change" });
    assert.ok(change.text.includes("đã được đổi"));
    assert.ok(change.text.includes(AT_TEXT));
    assert.ok(change.text.includes("Các thiết bị khác đã bị đăng xuất."));
    assertSafe(change, ["An"]);
  });

  it("accountDeletedMail", () => {
    const mail = accountDeletedMail({ email: EMAIL, name: evil("An"), deletedAt: AT });
    assert.equal(mail.kind, "ACCOUNT_DELETED");
    assert.equal(mail.subject, "Tài khoản Gia Phả Số của bạn đã bị xóa");
    assert.ok(mail.text.includes(AT_TEXT));
    assert.ok(mail.html.includes(AT_TEXT));
    assertSafe(mail, ["An"]);
  });

  it("adminNoticeMail: tiêu đề, nội dung, lý do, nút tùy chọn", () => {
    const mail = adminNoticeMail({
      email: EMAIL,
      name: evil("An"),
      title: evil("Khóa"),
      message: evil("Nội dung"),
      reason: evil("Lý do"),
      url: `${ORIGIN}/trees/t1?a=1&b=2`,
      buttonLabel: evil("Nút"),
    });
    assert.equal(mail.kind, "ADMIN_NOTICE");
    assert.equal(mail.subject, evil("Khóa"));
    assert.ok(mail.text.includes(`Lý do: ${evil("Lý do")}.`));
    assert.ok(mail.text.endsWith(` ${ORIGIN}/trees/t1?a=1&b=2`));
    assert.ok(mail.html.includes(`href="${ORIGIN}/trees/t1?a=1&amp;b=2"`));
    assertSafe(mail, ["An", "Khóa", "Nội dung", "Lý do", "Nút"], ["An", "Nội dung", "Lý do"]);

    const plain = adminNoticeMail({ email: EMAIL, name: "An", title: "T", message: "M", reason: "R" });
    assert.ok(!plain.html.includes("href="));
    assert.equal(plain.text, "Xin chào An, M Lý do: R.");
  });
});

describe("mẫu email gia phả", () => {
  const expiresAt = new Date("2026-12-31T20:00:00Z");

  it("treeInvitationMail: mời tham gia, kèm hồ sơ, nhánh và quyền", () => {
    const mail = treeInvitationMail({
      email: EMAIL,
      inviterName: evil("Ông"),
      treeName: evil("Họ"),
      personName: evil("Hồ sơ"),
      branchNames: [evil("Nhánh 1"), "Nhánh 2"],
      canCreateEvent: true,
      canContributeArchive: true,
      url: `${ORIGIN}/invitations/abc`,
      expiresAt,
    });
    assert.equal(mail.kind, "TREE_INVITATION");
    assert.equal(mail.subject, `Lời mời tham gia gia phả ${evil("Họ")}`);
    assert.ok(mail.text.includes(`Hồ sơ: ${evil("Hồ sơ")}.`));
    assert.ok(mail.text.includes(`Quản lý nhánh: ${evil("Nhánh 1")}, Nhánh 2.`));
    assert.ok(mail.text.includes("Quyền: Tạo sự kiện, Tải tư liệu lên kho lưu trữ."));
    assert.ok(mail.text.includes("hiệu lực đến 1/1/2027"));
    assert.ok(mail.text.endsWith(`${ORIGIN}/invitations/abc`));
    assert.ok(mail.html.includes(`href="${ORIGIN}/invitations/abc"`));
    assert.ok(mail.html.includes(`Lời mời dành riêng cho ${EMAIL}, có hiệu lực đến 1/1/2027`));
    assertSafe(mail, ["Ông", "Họ", "Hồ sơ", "Nhánh 1"]);
  });

  it("treeInvitationMail: thành viên sẵn có chỉ liên kết hồ sơ, không nhắc quyền kho lưu trữ", () => {
    const mail = treeInvitationMail({
      email: EMAIL,
      inviterName: evil("Ông"),
      treeName: evil("Họ"),
      personName: evil("Hồ sơ"),
      canContributeArchive: true,
      alreadyMember: true,
      url: `${ORIGIN}/invitations/abc`,
      expiresAt,
    });
    assert.equal(mail.subject, `Lời mời liên kết hồ sơ trong gia phả ${evil("Họ")}`);
    assert.ok(mail.text.startsWith(`${evil("Ông")} mời bạn liên kết tài khoản với hồ sơ ${evil("Hồ sơ")}`));
    assert.ok(!mail.text.includes("Tải tư liệu"));
    assert.ok(!mail.text.includes("Hồ sơ: "));
    assertSafe(mail, ["Ông", "Họ", "Hồ sơ"]);
  });

  it("treeInvitationMail: không có hồ sơ thì không có dòng chi tiết", () => {
    const mail = treeInvitationMail({
      email: EMAIL,
      inviterName: "Ông",
      treeName: "Họ Nguyễn",
      personName: null,
      url: `${ORIGIN}/invitations/abc`,
      expiresAt,
    });
    assert.equal(
      mail.text,
      `Ông mời bạn cùng xem gia phả Họ Nguyễn. Đăng nhập bằng email này và mở link sau để chấp nhận (hiệu lực đến 1/1/2027): ${ORIGIN}/invitations/abc`,
    );
  });

  it("treeDeletedMail: người xóa và người khác", () => {
    const other = treeDeletedMail({
      email: EMAIL,
      name: evil("An"),
      treeName: evil("Họ"),
      deletedByName: evil("Trưởng họ"),
      isActor: false,
      deletedAt: AT,
    });
    assert.equal(other.kind, "TREE_DELETED");
    assert.equal(other.subject, `Gia phả "${evil("Họ")}" đã bị xóa`);
    assert.ok(other.text.includes(`${evil("Trưởng họ")} đã xóa gia phả`));
    assert.ok(other.text.includes(`Thời gian: ${AT_TEXT}.`));
    assert.ok(other.html.includes(`href="${ORIGIN}/"`));
    assertSafe(other, ["An", "Họ", "Trưởng họ"]);

    const actor = treeDeletedMail({
      email: EMAIL,
      name: evil("An"),
      treeName: evil("Họ"),
      deletedByName: evil("Trưởng họ"),
      isActor: true,
      deletedAt: AT,
    });
    assert.ok(actor.text.includes(`Bạn đã xóa gia phả "${evil("Họ")}"`));
    assert.ok(!actor.text.includes("Trưởng họ"));
    assertSafe(actor, ["An", "Họ"]);
  });

  it("accessRemovedMail", () => {
    const mail = accessRemovedMail({
      email: EMAIL,
      name: evil("An"),
      treeName: evil("Họ"),
      removedByName: evil("Trưởng họ"),
    });
    assert.equal(mail.kind, "ACCESS_REMOVED");
    assert.equal(mail.subject, `Bạn đã được gỡ khỏi gia phả "${evil("Họ")}"`);
    assertSafe(mail, ["An", "Họ", "Trưởng họ"]);
  });

  it("changeRejectedMail: có và không có lý do", () => {
    const mail = changeRejectedMail({
      email: EMAIL,
      name: evil("An"),
      treeName: evil("Họ"),
      ownerName: evil("Trưởng họ"),
      reason: evil("Sai ngày"),
      url: `${ORIGIN}/trees/t1/drafts`,
    });
    assert.equal(mail.kind, "CHANGE_REJECTED");
    assert.ok(mail.text.includes(`Lý do: ${evil("Sai ngày")}.`));
    assert.ok(mail.text.endsWith(`${ORIGIN}/trees/t1/drafts`));
    assertSafe(mail, ["An", "Họ", "Trưởng họ", "Sai ngày"], ["An", "Trưởng họ", "Sai ngày"]);
    assert.ok(mail.subject.includes(evil("Họ")));

    const noReason = changeRejectedMail({
      email: EMAIL,
      name: "An",
      treeName: "Họ",
      ownerName: "Ông",
      reason: null,
      url: "u",
    });
    assert.ok(!noReason.text.includes("Lý do"));
    assert.ok(!noReason.html.includes("Lý do"));
  });

  it("accessRequestDecidedMail: duyệt và từ chối", () => {
    const approved = accessRequestDecidedMail({
      email: EMAIL,
      name: evil("An"),
      treeName: evil("Họ"),
      approved: true,
      summary: evil("Xin quyền"),
      reason: null,
      url: `${ORIGIN}/trees/t1`,
    });
    assert.equal(approved.kind, "ACCESS_REQUEST_APPROVED");
    assert.ok(approved.subject.endsWith("đã được duyệt"));
    assert.ok(approved.text.includes(`Yêu cầu: ${evil("Xin quyền")}.`));
    assertSafe(approved, ["An", "Họ", "Xin quyền"], ["An", "Xin quyền"]);

    const rejected = accessRequestDecidedMail({
      email: EMAIL,
      name: evil("An"),
      treeName: evil("Họ"),
      approved: false,
      summary: evil("Xin quyền"),
      reason: evil("Chưa rõ"),
      url: `${ORIGIN}/trees/t1`,
    });
    assert.equal(rejected.kind, "ACCESS_REQUEST_REJECTED");
    assert.ok(rejected.subject.endsWith("bị từ chối"));
    assert.ok(rejected.text.includes(`Lý do: ${evil("Chưa rõ")}.`));
    assertSafe(rejected, ["An", "Họ", "Xin quyền", "Chưa rõ"], ["An", "Xin quyền", "Chưa rõ"]);
  });
});

describe("mẫu email sự kiện", () => {
  const base = {
    email: EMAIL,
    eventTitle: evil("Giỗ tổ"),
    treeName: evil("Họ"),
    startAt: AT,
    location: evil("Nhà thờ họ"),
  };

  it("eventInvitationMail: mời và mời lại", () => {
    const mail = eventInvitationMail({ ...base, inviterName: evil("Ông"), reinvited: false, url: `${ORIGIN}/e/1` });
    assert.equal(mail.kind, "EVENT_INVITATION");
    assert.equal(mail.subject, `Lời mời tham gia sự kiện: ${evil("Giỗ tổ")}`);
    assert.ok(mail.text.includes(`Thời gian: ${AT_TEXT}.`));
    assert.ok(mail.text.includes(`Địa điểm: ${evil("Nhà thờ họ")}.`));
    assert.ok(mail.html.includes(AT_TEXT));
    assertSafe(mail, ["Giỗ tổ", "Họ", "Nhà thờ họ", "Ông"]);

    const again = eventInvitationMail({ ...base, location: null, inviterName: "Ông", reinvited: true, url: "u" });
    assert.equal(again.kind, "EVENT_REINVITATION");
    assert.ok(again.text.startsWith("Ông mời lại bạn"));
    assert.ok(!again.text.includes("Địa điểm"));
    assert.ok(!again.html.includes("Địa điểm"));
  });

  it("eventReminderMail", () => {
    const mail = eventReminderMail({ ...base, url: `${ORIGIN}/e/1` });
    assert.equal(mail.kind, "EVENT_REMINDER");
    assert.equal(mail.subject, `Nhắc sự kiện: ${evil("Giỗ tổ")}`);
    assert.ok(mail.text.includes("đang diễn ra"));
    assert.ok(mail.text.includes(`${AT_TEXT}.`));
    assertSafe(mail, ["Giỗ tổ", "Họ", "Nhà thờ họ"]);
  });

  it("eventCanceledMail", () => {
    const mail = eventCanceledMail({ ...base, canceledByName: evil("Ông") });
    assert.equal(mail.kind, "EVENT_CANCELED");
    assert.equal(mail.subject, `Sự kiện đã bị hủy: ${evil("Giỗ tổ")}`);
    assert.ok(mail.text.includes("(dự kiến"));
    assert.ok(mail.text.includes(`${AT_TEXT})`));
    assertSafe(mail, ["Giỗ tổ", "Họ", "Nhà thờ họ", "Ông"]);
  });

  it("eventUpdatedMail: liệt kê thay đổi cũ → mới", () => {
    const mail = eventUpdatedMail({
      email: EMAIL,
      eventTitle: evil("Giỗ tổ"),
      treeName: evil("Họ"),
      changes: [
        { label: "Địa điểm", before: evil("Cũ"), after: evil("Mới") },
        { label: "Thời gian", before: "8:00", after: "9:00" },
      ],
      url: `${ORIGIN}/e/1`,
    });
    assert.equal(mail.kind, "EVENT_UPDATED");
    assert.equal(mail.subject, `Sự kiện có thay đổi: ${evil("Giỗ tổ")}`);
    assert.ok(mail.text.includes(`Địa điểm: ${evil("Cũ")} → ${evil("Mới")}. Thời gian: 8:00 → 9:00.`));
    assert.ok(mail.html.includes("Địa điểm cũ"));
    assert.ok(mail.html.includes("Thời gian mới"));
    assertSafe(mail, ["Giỗ tổ", "Họ", "Cũ", "Mới"]);
  });
});
