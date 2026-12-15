/**
 * Nội dung các email: hàm thuần, trả về thư đã dựng xong (tiêu đề, bản text, bản HTML).
 * Gửi ngay qua `MailService.send` hoặc xếp hàng qua `MailOutboxService.enqueue`.
 * Mọi giá trị người dùng nhập phải qua `escapeHtml` trước khi chèn vào HTML.
 */

export interface MailMessage {
  /** Loại email, ghi vào hàng đợi để đọc log. */
  kind: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

export const webOrigin = () => process.env.WEB_ORIGIN ?? "http://localhost:5173";
/** Đường dẫn tuyệt đối tới một trang của web, ví dụ `webUrl("/trees")`. */
export const webUrl = (path: string) => `${webOrigin()}${path}`;

export function escapeHtml(value: string) {
  return value.replace(
    /[&<>'"]/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[
        character
      ]!,
  );
}

/**
 * Bảng màu email, khớp với giao diện web: nền kem nhạt, thẻ trắng, chữ xanh rêu, điểm nhấn vàng đồng.
 * Email dùng style inline và bảng (table) vì nhiều trình đọc thư bỏ qua thẻ <style>.
 */
const color = {
  page: "#f4f2ec",
  card: "#ffffff",
  border: "#e4e8e3",
  ink: "#18332e",
  body: "#3d554d",
  muted: "#7a8981",
  accent: "#d7a95d",
  accentDeep: "#a06e2b",
  soft: "#faf6ee",
  softBorder: "#eadcbf",
};
const fontStack =
  "'DM Sans','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

/** Đoạn văn. Tham số là HTML: phần người dùng nhập phải escape trước. */
const paragraph = (html: string) =>
  `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${color.body}">${html}</p>`;

/** Chữ đậm, đã escape. */
const strong = (value: string) =>
  `<strong style="color:${color.ink}">${escapeHtml(value)}</strong>`;

const button = (label: string, url: string) =>
  `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0 6px"><tr><td style="border-radius:10px;background:${color.accent}"><a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 26px;font-family:${fontStack};font-size:15px;font-weight:700;color:${color.ink};text-decoration:none;border-radius:10px">${escapeHtml(label)}</a></td></tr></table>`;

/** Khối thông tin dạng "Nhãn: giá trị", ví dụ thời gian, địa điểm của sự kiện. Đã escape. */
const details = (rows: Array<[string, string]>) =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 4px;background:${color.soft};border:1px solid ${color.softBorder};border-radius:12px">${rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:12px 16px 0;font-size:13px;color:${color.muted};width:96px;vertical-align:top">${escapeHtml(label)}</td><td style="padding:12px 16px 0 0;font-size:15px;font-weight:600;color:${color.ink}">${escapeHtml(value)}</td></tr>`,
    )
    .join(
      "",
    )}<tr><td colspan="2" style="height:12px;line-height:12px;font-size:0">&nbsp;</td></tr></table>`;

/** Khung chung của mọi email: tên ứng dụng, thẻ nội dung, chân trang. */
function layout(input: {
  /** Dòng xem trước hiện trong hộp thư, không hiện trong nội dung. Văn bản thường, sẽ được escape. */
  preheader: string;
  /** Văn bản thường, sẽ được escape. */
  title: string;
  /** HTML: phần người dùng nhập phải escape trước. */
  body: string;
  /** Ghi chú nhỏ cuối thẻ, ví dụ lý do nhận email. HTML: phần người dùng nhập phải escape trước. */
  noteHtml?: string;
}) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.title)}</title></head><body style="margin:0;padding:0;background:${color.page};font-family:${fontStack};color:${color.ink}"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(input.preheader)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${color.page}"><tr><td align="center" style="padding:36px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px"><tr><td style="padding:0 4px 18px"><span style="font-size:19px;font-weight:700;letter-spacing:-0.01em;color:${color.ink}">Gia Phả Số</span></td></tr><tr><td style="background:${color.card};border:1px solid ${color.border};border-top:4px solid ${color.accent};border-radius:14px;padding:32px 32px 26px"><h1 style="margin:0 0 18px;font-size:22px;line-height:1.35;font-weight:700;color:${color.ink}">${escapeHtml(input.title)}</h1>${input.body}${input.noteHtml ? `<p style="margin:24px 0 0;padding-top:18px;border-top:1px solid ${color.border};font-size:13px;line-height:1.6;color:${color.muted}">${input.noteHtml}</p>` : ""}</td></tr><tr><td style="padding:18px 4px 0;font-size:12px;line-height:1.6;color:${color.muted}">Email tự động từ Gia Phả Số, vui lòng không trả lời thư này.</td></tr></table></td></tr></table></body></html>`;
}

const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** "Thứ Bảy, 6 tháng 12, 2026 lúc 09:00" theo giờ Việt Nam. */
export const formatDateTime = (value: Date) =>
  value.toLocaleString("vi-VN", {
    timeZone: VN_TIME_ZONE,
    dateStyle: "full",
    timeStyle: "short",
  });

const formatDate = (value: Date) =>
  value.toLocaleDateString("vi-VN", { timeZone: VN_TIME_ZONE });

const greetingHtml = (name: string) =>
  paragraph(`Xin chào ${strong(name)},`);

// ── Tài khoản ───────────────────────────────────────────────────────────────

export function verificationCodeMail(input: {
  email: string;
  name?: string | null;
  code: string;
  purpose: "register" | "reset" | "delete-account";
}): MailMessage {
  const isRegister = input.purpose === "register";
  const isDelete = input.purpose === "delete-account";
  const title = isRegister
    ? "Xác thực tài khoản Gia Phả Số"
    : isDelete
      ? "Xác nhận xóa tài khoản Gia Phả Số"
      : "Khôi phục mật khẩu Gia Phả Số";
  const action = isRegister
    ? "hoàn tất đăng ký"
    : isDelete
      ? "xác nhận xóa vĩnh viễn tài khoản"
      : "đặt lại mật khẩu";
  const greeting = input.name ? `Xin chào ${input.name},` : "Xin chào,";
  const html = layout({
    // Không đưa mã vào dòng xem trước: dòng này hiện cả trên màn hình khóa, thông báo hộp thư.
    preheader: `Mã xác thực để ${action}, hiệu lực trong 10 phút.`,
    title,
    body: `${paragraph(escapeHtml(greeting))}${paragraph(`Nhập mã dưới đây để ${action}. Mã có hiệu lực trong <strong style="color:${color.ink}">10 phút</strong>.`)}<div style="margin:22px 0 8px;padding:18px 12px;text-align:center;background:${color.soft};border:1px dashed ${color.softBorder};border-radius:12px;font-size:32px;line-height:1;letter-spacing:10px;font-weight:700;color:${color.ink}">${escapeHtml(input.code)}</div>`,
    noteHtml: isDelete
      ? "Không chia sẻ mã này với bất kỳ ai. Nếu bạn không yêu cầu xóa tài khoản, hãy bỏ qua email này và đổi mật khẩu Google của bạn."
      : "Không chia sẻ mã này với bất kỳ ai. Nếu bạn không thực hiện yêu cầu, hãy bỏ qua email này.",
  });
  return {
    kind: isRegister ? "VERIFY_REGISTER" : isDelete ? "VERIFY_ACCOUNT_DELETE" : "VERIFY_RESET",
    to: input.email,
    subject: title,
    text: `${greeting} Mã xác thực để ${action}: ${input.code}. Mã có hiệu lực trong 10 phút.`,
    html,
  };
}

export function registrationSuccessMail(input: {
  email: string;
  name: string;
}): MailMessage {
  const title = "Chào mừng bạn đến với Gia Phả Số";
  const url = webUrl("/trees");
  return {
    kind: "REGISTRATION_SUCCESS",
    to: input.email,
    subject: "Đăng ký tài khoản thành công",
    text: `Xin chào ${input.name}, tài khoản Gia Phả Số của bạn đã được tạo thành công. Bắt đầu sử dụng tại: ${url}`,
    html: layout({
      preheader: "Tài khoản của bạn đã sẵn sàng.",
      title,
      body: `${greetingHtml(input.name)}${paragraph("Tài khoản của bạn đã được tạo. Giờ bạn có thể lập gia phả, mời người thân cùng ghi chép và lưu giữ ảnh, tư liệu của gia đình.")}${button("Bắt đầu sử dụng", url)}`,
      noteHtml:
        "Nếu bạn không đăng ký tài khoản này, vui lòng liên hệ quản trị viên để được hỗ trợ.",
    }),
  };
}

/**
 * Báo mật khẩu vừa thay đổi. `via`: "reset" là đặt lại qua quên mật khẩu (mọi thiết bị bị đăng
 * xuất), "change" là tự đổi khi đang đăng nhập (thiết bị đang dùng vẫn đăng nhập).
 */
export function passwordChangedMail(input: {
  email: string;
  name: string;
  changedAt: Date;
  via?: "reset" | "change";
}): MailMessage {
  const title = "Mật khẩu Gia Phả Số của bạn vừa được đổi";
  const time = formatDateTime(input.changedAt);
  const url = webUrl("/auth?mode=forgot-password");
  const changed = input.via === "change";
  const action = changed ? "đổi" : "đặt lại";
  const signedOut = changed
    ? "Các thiết bị khác đã bị đăng xuất."
    : "Mọi phiên đăng nhập cũ đã bị đăng xuất.";
  return {
    kind: "PASSWORD_CHANGED",
    to: input.email,
    subject: title,
    text: `Xin chào ${input.name}, mật khẩu tài khoản Gia Phả Số của bạn đã được ${action} lúc ${time}. ${signedOut} Nếu không phải bạn, hãy đặt lại mật khẩu ngay tại ${url} và liên hệ quản trị viên.`,
    html: layout({
      preheader: signedOut,
      title,
      body: `${greetingHtml(input.name)}${paragraph(`Mật khẩu tài khoản của bạn vừa được ${action}. ${changed ? "Các thiết bị khác" : "Mọi thiết bị"} đang đăng nhập đã bị đăng xuất.`)}${details([["Thời gian", time]])}${paragraph("Nếu không phải bạn thực hiện, hãy đặt lại mật khẩu ngay và liên hệ quản trị viên.")}${button("Đặt lại mật khẩu", url)}`,
      noteHtml: "Bạn nhận email này để bảo vệ tài khoản. Nếu chính bạn vừa đổi mật khẩu, không cần làm gì thêm.",
    }),
  };
}

/** Báo tài khoản đã bị xóa vĩnh viễn theo yêu cầu của chính chủ tài khoản. */
export function accountDeletedMail(input: {
  email: string;
  name: string;
  deletedAt: Date;
}): MailMessage {
  const title = "Tài khoản Gia Phả Số của bạn đã bị xóa";
  const time = formatDateTime(input.deletedAt);
  return {
    kind: "ACCOUNT_DELETED",
    to: input.email,
    subject: title,
    text: `Xin chào ${input.name}, tài khoản Gia Phả Số của bạn đã bị xóa vĩnh viễn lúc ${time}. Trang cá nhân, tư liệu cá nhân, thông báo và lịch sử trò chuyện với AI đã bị xóa. Hồ sơ của bạn trong các gia phả vẫn do trưởng họ quản lý. Nếu không phải bạn thực hiện, hãy liên hệ quản trị viên ngay.`,
    html: layout({
      preheader: "Tài khoản của bạn đã bị xóa vĩnh viễn.",
      title,
      body: `${greetingHtml(input.name)}${paragraph("Tài khoản của bạn đã bị xóa vĩnh viễn theo yêu cầu. Trang cá nhân, tư liệu cá nhân, thông báo và lịch sử trò chuyện với AI đã bị xóa, và bạn không còn là thành viên của gia phả nào.")}${details([["Thời gian", time]])}${paragraph("Hồ sơ của bạn trong các gia phả (tên, ngày sinh, quan hệ) vẫn do trưởng họ quản lý. Các trường bạn đặt Riêng tư đã bị xóa. Bạn có thể đăng ký lại bằng email này bất cứ lúc nào.")}`,
      noteHtml: "Nếu không phải bạn thực hiện, hãy liên hệ quản trị viên Gia Phả Số ngay.",
    }),
  };
}

/** Thông báo của quản trị viên: khóa, mở khóa tài khoản hoặc gia phả, đổi vai trò. Lý do luôn hiện rõ. */
export function adminNoticeMail(input: {
  email: string;
  name: string;
  title: string;
  message: string;
  reason: string;
  url?: string;
  buttonLabel?: string;
}): MailMessage {
  return {
    kind: "ADMIN_NOTICE",
    to: input.email,
    subject: input.title,
    text: `Xin chào ${input.name}, ${input.message} Lý do: ${input.reason}.${input.url ? ` ${input.url}` : ""}`,
    html: layout({
      preheader: input.message,
      title: input.title,
      body: `${greetingHtml(input.name)}${paragraph(escapeHtml(input.message))}${details([["Lý do", input.reason]])}${input.url ? button(input.buttonLabel ?? "Mở Gia Phả Số", input.url) : ""}`,
      noteHtml:
        "Nếu bạn cho rằng đây là nhầm lẫn, hãy liên hệ quản trị viên Gia Phả Số để được xem xét lại.",
    }),
  };
}

// ── Gia phả và quyền ────────────────────────────────────────────────────────

/**
 * Lời mời vào gia phả, hoặc lời mời liên kết hồ sơ khi người nhận đã là thành viên (`alreadyMember`).
 * Tên hồ sơ, nhánh truyền dạng nhãn đã có mã số, ví dụ "#12 Lê Văn An".
 */
export function treeInvitationMail(input: {
  email: string;
  inviterName: string;
  treeName: string;
  personName: string | null;
  /** Các nhánh được giao quản lý khi chấp nhận. */
  branchNames?: string[];
  canCreateEvent?: boolean;
  /** Chỉ áp dụng khi người nhận chưa là thành viên. */
  canContributeArchive?: boolean;
  /** Người nhận đã ở trong gia phả: lời mời chỉ để liên kết hồ sơ, giao thêm quyền. */
  alreadyMember?: boolean;
  url: string;
  expiresAt: Date;
}): MailMessage {
  const linkOnly = Boolean(input.alreadyMember && input.personName);
  const title = linkOnly
    ? `Lời mời liên kết hồ sơ trong gia phả ${input.treeName}`
    : `Lời mời tham gia gia phả ${input.treeName}`;
  const expires = formatDate(input.expiresAt);
  const intro = linkOnly
    ? `${input.inviterName} mời bạn liên kết tài khoản với hồ sơ ${input.personName} trong gia phả ${input.treeName}.`
    : `${input.inviterName} mời bạn cùng xem gia phả ${input.treeName}.`;
  const introHtml = linkOnly
    ? `${strong(input.inviterName)} mời bạn liên kết tài khoản với hồ sơ ${strong(input.personName!)} trong gia phả ${strong(input.treeName)}.`
    : `${strong(input.inviterName)} mời bạn cùng xem gia phả ${strong(input.treeName)}.`;
  const personNote = input.personName
    ? "Sau khi chấp nhận, chỉ bạn sửa được thông tin cá nhân trên hồ sơ này."
    : "";
  const permissions = [
    input.canCreateEvent && "Tạo sự kiện",
    !input.alreadyMember && input.canContributeArchive && "Tải tư liệu lên kho lưu trữ",
  ].filter((item): item is string => Boolean(item));
  const branches = input.branchNames ?? [];
  const rows: Array<[string, string]> = [
    // Lời mời chỉ để liên kết đã nêu tên hồ sơ ở câu đầu.
    ...(input.personName && !linkOnly ? [["Hồ sơ", input.personName] as [string, string]] : []),
    ...(branches.length ? [["Quản lý nhánh", branches.join(", ")] as [string, string]] : []),
    ...(permissions.length ? [["Quyền", permissions.join(", ")] as [string, string]] : []),
  ];
  const rowsText = rows.map(([label, value]) => `${label}: ${value}.`).join(" ");
  return {
    kind: "TREE_INVITATION",
    to: input.email,
    subject: title,
    text: `${intro}${rowsText ? ` ${rowsText}` : ""}${personNote ? ` ${personNote}` : ""} Đăng nhập bằng email này và mở link sau để chấp nhận (hiệu lực đến ${expires}): ${input.url}`,
    html: layout({
      preheader: intro,
      title,
      body: `${paragraph("Xin chào,")}${paragraph(introHtml)}${rows.length ? details(rows) : ""}${personNote ? paragraph(escapeHtml(personNote)) : ""}${button("Xem lời mời", input.url)}`,
      noteHtml: `Lời mời dành riêng cho ${escapeHtml(input.email)}, có hiệu lực đến ${escapeHtml(expires)}. Hãy đăng nhập hoặc đăng ký bằng đúng email này rồi bấm Chấp nhận. Nếu bạn không quen người mời, hãy bỏ qua email.`,
    }),
  };
}

export function treeDeletedMail(input: {
  email: string;
  name: string;
  treeName: string;
  deletedByName: string;
  /** Người nhận là chính người xóa: email là xác nhận. */
  isActor: boolean;
  deletedAt: Date;
}): MailMessage {
  const title = `Gia phả "${input.treeName}" đã bị xóa`;
  const time = formatDateTime(input.deletedAt);
  const message = input.isActor
    ? `Bạn đã xóa gia phả "${input.treeName}". Toàn bộ hồ sơ, quan hệ, sự kiện và tư liệu của gia phả đã bị xóa vĩnh viễn.`
    : `${input.deletedByName} đã xóa gia phả "${input.treeName}". Bạn không còn xem được gia phả này. Toàn bộ hồ sơ, quan hệ, sự kiện và tư liệu của gia phả đã bị xóa vĩnh viễn.`;
  return {
    kind: "TREE_DELETED",
    to: input.email,
    subject: title,
    text: `Xin chào ${input.name}, ${message} Thời gian: ${time}.`,
    html: layout({
      preheader: message,
      title,
      body: `${greetingHtml(input.name)}${paragraph(escapeHtml(message))}${details([
        ["Gia phả", input.treeName],
        ["Người xóa", input.isActor ? "Bạn" : input.deletedByName],
        ["Thời gian", time],
      ])}${button("Mở danh sách gia phả", webUrl("/"))}`,
      noteHtml: input.isActor
        ? "Email này xác nhận thao tác xóa của bạn. Nếu không phải bạn thực hiện, hãy đổi mật khẩu và liên hệ quản trị viên."
        : "Nếu bạn cần dữ liệu của gia phả này, hãy liên hệ người đã xóa.",
    }),
  };
}

export function accessRemovedMail(input: {
  email: string;
  name: string;
  treeName: string;
  removedByName: string;
}): MailMessage {
  const title = `Bạn đã được gỡ khỏi gia phả "${input.treeName}"`;
  const message = `${input.removedByName} đã gỡ bạn khỏi gia phả "${input.treeName}". Bạn không còn xem được gia phả này.`;
  return {
    kind: "ACCESS_REMOVED",
    to: input.email,
    subject: title,
    text: `Xin chào ${input.name}, ${message}`,
    html: layout({
      preheader: message,
      title,
      body: `${greetingHtml(input.name)}${paragraph(escapeHtml(message))}${button("Mở danh sách gia phả", webUrl("/"))}`,
      noteHtml: "Nếu bạn cho rằng đây là nhầm lẫn, hãy liên hệ trưởng họ của gia phả.",
    }),
  };
}

export function changeRejectedMail(input: {
  email: string;
  name: string;
  treeName: string;
  ownerName: string;
  reason: string | null;
  url: string;
}): MailMessage {
  const title = `Thay đổi của bạn trong gia phả "${input.treeName}" chưa được duyệt`;
  const message = `${input.ownerName} đã từ chối các thay đổi bạn gửi. Bản nháp đã trở lại để bạn sửa rồi gửi lại.`;
  return {
    kind: "CHANGE_REJECTED",
    to: input.email,
    subject: title,
    text: `Xin chào ${input.name}, ${message}${input.reason ? ` Lý do: ${input.reason}.` : ""} ${input.url}`,
    html: layout({
      preheader: message,
      title,
      body: `${greetingHtml(input.name)}${paragraph(escapeHtml(message))}${input.reason ? details([["Lý do", input.reason]]) : ""}${button("Mở bản nháp", input.url)}`,
    }),
  };
}

export function accessRequestDecidedMail(input: {
  email: string;
  name: string;
  treeName: string;
  approved: boolean;
  /** Mô tả yêu cầu, ví dụ "Mời an@example.com, liên kết hồ sơ Lê Văn An". */
  summary: string;
  reason: string | null;
  url: string;
}): MailMessage {
  const title = input.approved
    ? `Yêu cầu của bạn trong gia phả "${input.treeName}" đã được duyệt`
    : `Yêu cầu của bạn trong gia phả "${input.treeName}" bị từ chối`;
  const message = input.approved
    ? "Trưởng họ đã duyệt và thực hiện yêu cầu của bạn."
    : "Trưởng họ đã từ chối yêu cầu của bạn.";
  const rows: Array<[string, string]> = [
    ["Yêu cầu", input.summary],
    ...(input.reason ? [["Lý do", input.reason] as [string, string]] : []),
  ];
  return {
    kind: input.approved ? "ACCESS_REQUEST_APPROVED" : "ACCESS_REQUEST_REJECTED",
    to: input.email,
    subject: title,
    text: `Xin chào ${input.name}, ${message} Yêu cầu: ${input.summary}.${input.reason ? ` Lý do: ${input.reason}.` : ""} ${input.url}`,
    html: layout({
      preheader: message,
      title,
      body: `${greetingHtml(input.name)}${paragraph(escapeHtml(message))}${details(rows)}${button("Mở gia phả", input.url)}`,
    }),
  };
}

// ── Sự kiện ─────────────────────────────────────────────────────────────────

const eventRows = (input: {
  treeName: string;
  startAt: Date;
  location: string | null;
}): Array<[string, string]> => [
  ["Gia phả", input.treeName],
  ["Thời gian", formatDateTime(input.startAt)],
  ...(input.location ? [["Địa điểm", input.location] as [string, string]] : []),
];

/** Lời mời tham gia sự kiện. `reinvited`: mời lại người đã từ chối. */
export function eventInvitationMail(input: {
  email: string;
  inviterName: string;
  eventTitle: string;
  treeName: string;
  startAt: Date;
  location: string | null;
  reinvited: boolean;
  url: string;
}): MailMessage {
  const title = `Lời mời tham gia sự kiện: ${input.eventTitle}`;
  const time = formatDateTime(input.startAt);
  const intro = input.reinvited
    ? `${input.inviterName} mời lại bạn tham gia sự kiện ${input.eventTitle} của gia phả ${input.treeName}.`
    : `${input.inviterName} mời bạn tham gia sự kiện ${input.eventTitle} của gia phả ${input.treeName}.`;
  return {
    kind: input.reinvited ? "EVENT_REINVITATION" : "EVENT_INVITATION",
    to: input.email,
    subject: title,
    text: `${intro} Thời gian: ${time}.${input.location ? ` Địa điểm: ${input.location}.` : ""} Mở link sau để chấp nhận hoặc từ chối: ${input.url}`,
    html: layout({
      preheader: intro,
      title,
      body: `${paragraph(`${strong(input.inviterName)} ${input.reinvited ? "mời lại" : "mời"} bạn tham gia sự kiện ${strong(input.eventTitle)}.`)}${details(eventRows(input))}${paragraph("Hãy mở sự kiện và bấm Chấp nhận hoặc Từ chối để người tổ chức biết.")}${button("Trả lời lời mời", input.url)}`,
      noteHtml: "Bạn nhận email này vì được thêm vào danh sách khách mời của sự kiện.",
    }),
  };
}

export function eventReminderMail(input: {
  email: string;
  eventTitle: string;
  treeName: string;
  startAt: Date;
  location: string | null;
  url: string;
}): MailMessage {
  const time = formatDateTime(input.startAt);
  return {
    kind: "EVENT_REMINDER",
    to: input.email,
    subject: `Nhắc sự kiện: ${input.eventTitle}`,
    text: `${input.eventTitle} của ${input.treeName} đang diễn ra lúc ${time}.${input.location ? ` Địa điểm: ${input.location}.` : ""} ${input.url}`,
    html: layout({
      preheader: `${input.eventTitle} đang diễn ra.`,
      title: input.eventTitle,
      body: `${paragraph(`Sự kiện của gia phả ${strong(input.treeName)} đang diễn ra.`)}${details(eventRows(input))}${button("Xem chi tiết sự kiện", input.url)}`,
      noteHtml: "Bạn nhận email này vì có tên trong danh sách khách mời của sự kiện.",
    }),
  };
}

export function eventCanceledMail(input: {
  email: string;
  eventTitle: string;
  treeName: string;
  startAt: Date;
  location: string | null;
  canceledByName: string;
}): MailMessage {
  const title = `Sự kiện đã bị hủy: ${input.eventTitle}`;
  const time = formatDateTime(input.startAt);
  return {
    kind: "EVENT_CANCELED",
    to: input.email,
    subject: title,
    text: `${input.canceledByName} đã hủy sự kiện ${input.eventTitle} của gia phả ${input.treeName} (dự kiến lúc ${time}).${input.location ? ` Địa điểm: ${input.location}.` : ""}`,
    html: layout({
      preheader: `${input.eventTitle} sẽ không diễn ra.`,
      title,
      body: `${paragraph(`${strong(input.canceledByName)} đã hủy sự kiện ${strong(input.eventTitle)}. Sự kiện sẽ không diễn ra.`)}${details(eventRows(input))}`,
      noteHtml: "Bạn nhận email này vì có tên trong danh sách khách mời của sự kiện.",
    }),
  };
}

export function eventUpdatedMail(input: {
  email: string;
  eventTitle: string;
  treeName: string;
  /** Từng thay đổi: nhãn, giá trị cũ, giá trị mới. */
  changes: Array<{ label: string; before: string; after: string }>;
  url: string;
}): MailMessage {
  const title = `Sự kiện có thay đổi: ${input.eventTitle}`;
  const lines = input.changes.map(
    (change) => `${change.label}: ${change.before} → ${change.after}`,
  );
  return {
    kind: "EVENT_UPDATED",
    to: input.email,
    subject: title,
    text: `Sự kiện ${input.eventTitle} của gia phả ${input.treeName} vừa được cập nhật. ${lines.join(". ")}. ${input.url}`,
    html: layout({
      preheader: lines.join(". "),
      title,
      body: `${paragraph(`Sự kiện của gia phả ${strong(input.treeName)} vừa được cập nhật.`)}${details(
        input.changes.flatMap((change): Array<[string, string]> => [
          [`${change.label} cũ`, change.before],
          [`${change.label} mới`, change.after],
        ]),
      )}${button("Xem chi tiết sự kiện", input.url)}`,
      noteHtml: "Bạn nhận email này vì đã nhận lời tham gia sự kiện.",
    }),
  };
}
