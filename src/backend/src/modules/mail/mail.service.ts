import { Injectable, Logger } from "@nestjs/common";
import nodemailer from "nodemailer";

function escapeHtml(value: string) {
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

const paragraph = (html: string) =>
  `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${color.body}">${html}</p>`;

const button = (label: string, url: string) =>
  `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0 6px"><tr><td style="border-radius:10px;background:${color.accent}"><a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 26px;font-family:${fontStack};font-size:15px;font-weight:700;color:${color.ink};text-decoration:none;border-radius:10px">${escapeHtml(label)}</a></td></tr></table>`;

/** Khối thông tin dạng "Nhãn: giá trị", ví dụ thời gian, địa điểm của sự kiện. */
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
  /** Dòng xem trước hiện trong hộp thư, không hiện trong nội dung. */
  preheader: string;
  title: string;
  body: string;
  /** Ghi chú nhỏ cuối thẻ, ví dụ lý do nhận email. */
  note?: string;
}) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.title)}</title></head><body style="margin:0;padding:0;background:${color.page};font-family:${fontStack};color:${color.ink}"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(input.preheader)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${color.page}"><tr><td align="center" style="padding:36px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px"><tr><td style="padding:0 4px 18px"><span style="font-size:19px;font-weight:700;letter-spacing:-0.01em;color:${color.ink}">Gia Phả Số</span></td></tr><tr><td style="background:${color.card};border:1px solid ${color.border};border-top:4px solid ${color.accent};border-radius:14px;padding:32px 32px 26px"><h1 style="margin:0 0 18px;font-size:22px;line-height:1.35;font-weight:700;color:${color.ink}">${escapeHtml(input.title)}</h1>${input.body}${input.note ? `<p style="margin:24px 0 0;padding-top:18px;border-top:1px solid ${color.border};font-size:13px;line-height:1.6;color:${color.muted}">${input.note}</p>` : ""}</td></tr><tr><td style="padding:18px 4px 0;font-size:12px;line-height:1.6;color:${color.muted}">Email tự động từ Gia Phả Số, vui lòng không trả lời thư này.</td></tr></table></td></tr></table></body></html>`;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "127.0.0.1",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === "true",
    ...(process.env.SMTP_USER
      ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }
      : {}),
  });

  private send(input: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }) {
    return this.transporter.sendMail({
      from: process.env.SMTP_FROM ?? "Gia Phả Số <no-reply@example.local>",
      ...input,
    });
  }

  async sendVerificationCode(input: {
    email: string;
    name?: string | null;
    code: string;
    purpose: "register" | "reset";
  }) {
    const isRegister = input.purpose === "register";
    const title = isRegister
      ? "Xác thực tài khoản Gia Phả Số"
      : "Khôi phục mật khẩu Gia Phả Số";
    const action = isRegister ? "hoàn tất đăng ký" : "đặt lại mật khẩu";
    const greeting = input.name ? `Xin chào ${input.name},` : "Xin chào,";
    const code = escapeHtml(input.code);
    const html = layout({
      preheader: `Mã xác thực của bạn: ${input.code}`,
      title,
      body: `${paragraph(escapeHtml(greeting))}${paragraph(`Nhập mã dưới đây để ${action}. Mã có hiệu lực trong <strong style="color:${color.ink}">10 phút</strong>.`)}<div style="margin:22px 0 8px;padding:18px 12px;text-align:center;background:${color.soft};border:1px dashed ${color.softBorder};border-radius:12px;font-size:32px;line-height:1;letter-spacing:10px;font-weight:700;color:${color.ink}">${code}</div>`,
      note: "Không chia sẻ mã này với bất kỳ ai. Nếu bạn không thực hiện yêu cầu, hãy bỏ qua email này.",
    });
    await this.send({
      to: input.email,
      subject: title,
      text: `${greeting} Mã xác thực để ${action}: ${input.code}. Mã có hiệu lực trong 10 phút.`,
      html,
    });
    this.logger.log(
      `Sent ${input.purpose} verification email to ${input.email}`,
    );
  }

  async sendRegistrationSuccess(input: {
    email: string;
    name: string;
    url: string;
  }) {
    const title = "Chào mừng bạn đến với Gia Phả Số";
    const html = layout({
      preheader: "Tài khoản của bạn đã sẵn sàng.",
      title,
      body: `${paragraph(`Xin chào <strong style="color:${color.ink}">${escapeHtml(input.name)}</strong>,`)}${paragraph("Tài khoản của bạn đã được tạo. Giờ bạn có thể lập gia phả, mời người thân cùng ghi chép và lưu giữ ảnh, tư liệu của gia đình.")}${button("Bắt đầu sử dụng", input.url)}`,
      note: "Nếu bạn không đăng ký tài khoản này, vui lòng liên hệ quản trị viên để được hỗ trợ.",
    });
    await this.send({
      to: input.email,
      subject: "Đăng ký tài khoản thành công",
      text: `Xin chào ${input.name}, tài khoản Gia Phả Số của bạn đã được tạo thành công. Bắt đầu sử dụng tại: ${input.url}`,
      html,
    });
    this.logger.log(`Sent registration success email to ${input.email}`);
  }

  async sendTreeInvitation(input: {
    email: string;
    inviterName: string;
    treeName: string;
    personName: string | null;
    url: string;
    expiresAt: Date;
  }) {
    const title = `Lời mời tham gia gia phả ${input.treeName}`;
    const expires = input.expiresAt.toLocaleDateString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    });
    const strong = (value: string) =>
      `<strong style="color:${color.ink}">${escapeHtml(value)}</strong>`;
    const personLine = input.personName
      ? paragraph(
          `Sau khi chấp nhận, tài khoản của bạn sẽ được liên kết với hồ sơ ${strong(input.personName)} và bạn tự quản lý thông tin của mình.`,
        )
      : "";
    const html = layout({
      preheader: `${input.inviterName} mời bạn xem gia phả ${input.treeName}.`,
      title,
      body: `${paragraph("Xin chào,")}${paragraph(`${strong(input.inviterName)} mời bạn cùng xem gia phả ${strong(input.treeName)}.`)}${personLine}${button("Xem lời mời", input.url)}`,
      note: `Lời mời dành riêng cho ${escapeHtml(input.email)}, có hiệu lực đến ${escapeHtml(expires)}. Hãy đăng nhập hoặc đăng ký bằng đúng email này rồi bấm Chấp nhận. Nếu bạn không quen người mời, hãy bỏ qua email.`,
    });
    await this.send({
      to: input.email,
      subject: title,
      text: `${input.inviterName} mời bạn xem gia phả ${input.treeName}. Đăng nhập bằng email này và mở link sau để chấp nhận (hiệu lực đến ${expires}): ${input.url}`,
      html,
    });
    this.logger.log(`Sent tree invitation email to ${input.email}`);
  }

  /** Thông báo của quản trị viên: khóa, mở khóa tài khoản hoặc gia phả. Lý do luôn hiện rõ. */
  async sendAdminNotice(input: {
    email: string;
    name: string;
    title: string;
    message: string;
    reason: string;
    url?: string;
    buttonLabel?: string;
  }) {
    const html = layout({
      preheader: input.message,
      title: input.title,
      body: `${paragraph(`Xin chào <strong style="color:${color.ink}">${escapeHtml(input.name)}</strong>,`)}${paragraph(escapeHtml(input.message))}${details([["Lý do", input.reason]])}${input.url ? button(input.buttonLabel ?? "Mở Gia Phả Số", input.url) : ""}`,
      note: "Nếu bạn cho rằng đây là nhầm lẫn, hãy liên hệ quản trị viên Gia Phả Số để được xem xét lại.",
    });
    await this.send({
      to: input.email,
      subject: input.title,
      text: `Xin chào ${input.name}, ${input.message} Lý do: ${input.reason}.${input.url ? ` ${input.url}` : ""}`,
      html,
    });
    this.logger.log(`Sent admin notice "${input.title}" to ${input.email}`);
  }

  async sendEventReminder(input: {
    email: string;
    eventTitle: string;
    treeName: string;
    startAt: Date;
    location: string | null;
    url: string;
  }) {
    const title = `Nhắc sự kiện: ${input.eventTitle}`;
    const time = input.startAt.toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      dateStyle: "full",
      timeStyle: "short",
    });
    const rows: Array<[string, string]> = [
      ["Gia phả", input.treeName],
      ["Thời gian", time],
      ...(input.location
        ? [["Địa điểm", input.location] as [string, string]]
        : []),
    ];
    const html = layout({
      preheader: `${input.eventTitle} đang diễn ra.`,
      title: input.eventTitle,
      body: `${paragraph(`Sự kiện của gia phả <strong style="color:${color.ink}">${escapeHtml(input.treeName)}</strong> đang diễn ra.`)}${details(rows)}${button("Xem chi tiết sự kiện", input.url)}`,
      note: "Bạn nhận email này vì có tên trong danh sách khách mời của sự kiện.",
    });
    await this.send({
      to: input.email,
      subject: title,
      text: `${input.eventTitle} của ${input.treeName} đang diễn ra lúc ${time}.${input.location ? ` Địa điểm: ${input.location}.` : ""} ${input.url}`,
      html,
    });
    this.logger.log(`Sent event reminder email to ${input.email}`);
  }
}
