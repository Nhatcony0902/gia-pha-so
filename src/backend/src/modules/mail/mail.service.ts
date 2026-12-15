import { Injectable, Logger } from "@nestjs/common";
import nodemailer from "nodemailer";
import {
  treeInvitationMail,
  verificationCodeMail,
  type MailMessage,
} from "./mail-templates.js";

const DEFAULT_SMTP_HOST = "127.0.0.1";

/** Che bớt email trong log: "an.le@example.com" thành "a***@example.com". */
export const maskEmail = (email: string) => {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
};

/**
 * Gửi email qua SMTP ngay trong request. Chỉ dùng cho email người dùng đang chờ và cần biết ngay
 * nếu lỗi (mã OTP, lời mời). Email khác xếp hàng qua `MailOutboxService` để được gửi lại khi lỗi.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? DEFAULT_SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === "true",
    ...(process.env.SMTP_USER
      ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }
      : {}),
  });

  constructor() {
    if (
      process.env.NODE_ENV === "production" &&
      (!process.env.SMTP_HOST || !process.env.SMTP_FROM)
    )
      this.logger.warn(
        "SMTP_HOST hoặc SMTP_FROM chưa được cấu hình: email sẽ gửi tới máy chủ thử nghiệm mặc định và không đến người nhận",
      );
  }

  async send(message: MailMessage) {
    await this.transporter.sendMail({
      from: process.env.SMTP_FROM ?? "Gia Phả Số <no-reply@example.local>",
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    this.logger.log(`Sent ${message.kind} email to ${maskEmail(message.to)}`);
  }

  sendVerificationCode(input: Parameters<typeof verificationCodeMail>[0]) {
    return this.send(verificationCodeMail(input));
  }

  sendTreeInvitation(input: Parameters<typeof treeInvitationMail>[0]) {
    return this.send(treeInvitationMail(input));
  }
}
