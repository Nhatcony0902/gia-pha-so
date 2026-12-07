import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import type { BookPaperSize } from "@family-tree/shared-types";

/** Màu lấy từ bảng màu giao diện web (styles.css) để cuốn sách cùng tông với ứng dụng. */
export const COLORS = {
  ink: "#18332e",
  inkSoft: "#36584e",
  muted: "#61736a",
  subtle: "#71827a",
  accent: "#d7a95d",
  accentDeep: "#a06e2b",
  border: "#cad7d0",
  line: "#52796e",
  surface: "#ffffff",
  surfaceSoft: "#f4f7f5",
  male: "#77a7bd",
  female: "#c98da4",
  unknown: "#9ca9a3",
} as const;

export const FONT = {
  regular: "book-regular",
  bold: "book-bold",
  italic: "book-italic",
} as const;

const fontPath = (file: string) =>
  fileURLToPath(new URL(`../../../../assets/fonts/${file}`, import.meta.url));

export const MARGIN = { top: 62, bottom: 58, left: 58, right: 58 };

/** Khoảng cách thêm giữa các dòng chữ (point): đoạn văn và các dòng thông tin trong hồ sơ. */
export const LINE_GAP = { body: 4, field: 3 } as const;

/** Khổ giấy dọc (rộng × cao) tính bằng point, theo ISO 216 và khổ giấy Mỹ. */
export const PAPER_SIZES: Record<BookPaperSize, [number, number]> = {
  A4: [595.28, 841.89],
  A3: [841.89, 1190.55],
};

export type TocItem = {
  title: string;
  level: 1 | 2;
  page: number;
  destination: string;
};

/** Bọc PDFKit: trang dọc/ngang, tiêu đề mục, mục lục, đầu trang và số trang. */
export class PdfWriter {
  readonly doc: PDFKit.PDFDocument;
  readonly toc: TocItem[] = [];
  private destinationCount = 0;
  private outlineParent: PDFKit.PDFOutline | null = null;

  constructor(
    readonly paperSize: BookPaperSize,
    info: { title: string; createdAt: Date },
  ) {
    this.doc = new PDFDocument({
      size: PAPER_SIZES[paperSize],
      margins: MARGIN,
      bufferPages: true,
      autoFirstPage: false,
      info: {
        Title: info.title,
        Creator: "Gia Phả Số",
        Producer: "Gia Phả Số",
        CreationDate: info.createdAt,
      },
    });
    this.doc.registerFont(FONT.regular, fontPath("NotoSerif-Regular.ttf"));
    this.doc.registerFont(FONT.bold, fontPath("NotoSerif-Bold.ttf"));
    this.doc.registerFont(FONT.italic, fontPath("NotoSerif-Italic.ttf"));
  }

  /** Số trang hiện tại, đếm từ 1 (trang bìa là trang 1). */
  get pageNumber() {
    return this.doc.bufferedPageRange().count;
  }

  get left() {
    return this.doc.page.margins.left;
  }
  get contentWidth() {
    return (
      this.doc.page.width -
      this.doc.page.margins.left -
      this.doc.page.margins.right
    );
  }
  get bottom() {
    return this.doc.page.height - this.doc.page.margins.bottom;
  }

  portraitPage() {
    this.doc.addPage({
      size: PAPER_SIZES[this.paperSize],
      layout: "portrait",
      margins: MARGIN,
    });
    this.doc.x = this.left;
    this.doc.y = this.doc.page.margins.top;
  }

  landscapePage() {
    this.doc.addPage({
      size: PAPER_SIZES[this.paperSize],
      layout: "landscape",
      margins: MARGIN,
    });
    this.doc.x = this.left;
    this.doc.y = this.doc.page.margins.top;
  }

  /** Sang trang mới nếu không còn đủ chỗ cho khối cao `height`. */
  ensureSpace(height: number) {
    if (this.doc.y + height > this.bottom) this.portraitPage();
  }

  private destination() {
    const name = `muc-${++this.destinationCount}`;
    this.doc.addNamedDestination(name);
    return name;
  }

  /** Ghi một mục vào mục lục và bookmark của PDF, trỏ tới vị trí hiện tại. */
  mark(title: string, level: 1 | 2) {
    const destination = this.destination();
    this.toc.push({ title, level, page: this.pageNumber, destination });
    if (level === 1) this.outlineParent = this.doc.outline.addItem(title);
    else (this.outlineParent ?? this.doc.outline).addItem(title);
  }

  /** Mở một phần lớn của cuốn sách ở trang mới. */
  sectionTitle(title: string, options: { landscape?: boolean } = {}) {
    if (options.landscape) this.landscapePage();
    else this.portraitPage();
    this.mark(title, 1);
    this.doc
      .font(FONT.bold)
      .fontSize(20)
      .fillColor(COLORS.ink)
      .text(title, this.left, this.doc.page.margins.top, {
        width: this.contentWidth,
      });
    const y = this.doc.y + 6;
    this.doc
      .moveTo(this.left, y)
      .lineTo(this.left + 64, y)
      .lineWidth(2)
      .strokeColor(COLORS.accent)
      .stroke();
    this.doc.y = y + 18;
    this.doc.x = this.left;
  }

  heading(title: string, options: { toc?: boolean } = {}) {
    this.ensureSpace(60);
    this.doc.y += 6;
    if (options.toc) this.mark(title, 2);
    this.doc
      .font(FONT.bold)
      .fontSize(13.5)
      .fillColor(COLORS.accentDeep)
      .text(title, this.left, this.doc.y, { width: this.contentWidth });
    this.doc.y += 6;
  }

  paragraphs(text: string, options: { italic?: boolean } = {}) {
    for (const paragraph of text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean)) {
      this.doc
        .font(options.italic ? FONT.italic : FONT.regular)
        .fontSize(10.5)
        .fillColor(COLORS.ink)
        .text(paragraph, this.left, this.doc.y, {
          width: this.contentWidth,
          align: "justify",
          lineGap: LINE_GAP.body,
        });
      this.doc.y += 8;
    }
  }

  /** Danh sách gạch đầu dòng, mỗi ý một đoạn. */
  bullets(items: string[]) {
    const indent = 16;
    for (const item of items) {
      const y = this.doc.y;
      this.doc.font(FONT.regular).fontSize(10.5).fillColor(COLORS.accentDeep);
      this.fixedText("•", this.left + 4, y, { width: indent - 4 });
      this.doc
        .fillColor(COLORS.ink)
        .text(item, this.left + indent, y, {
          width: this.contentWidth - indent,
          lineGap: LINE_GAP.body,
        });
      this.doc.y += 5;
    }
    this.doc.x = this.left;
  }

  /** Chữ thường kèm nhãn đậm phía trước: "Sinh: 12/03/1905". */
  labeled(
    label: string,
    value: string,
    x = this.left,
    width = this.contentWidth,
  ) {
    this.doc
      .font(FONT.bold)
      .fontSize(10)
      .fillColor(COLORS.inkSoft)
      .text(`${label}: `, x, this.doc.y, {
        width,
        continued: true,
        lineGap: LINE_GAP.field,
      })
      .font(FONT.regular)
      .fillColor(COLORS.ink)
      .text(value, { lineGap: LINE_GAP.field });
  }

  muted(text: string, size = 9.5) {
    this.doc
      .font(FONT.italic)
      .fontSize(size)
      .fillColor(COLORS.muted)
      .text(text, this.left, this.doc.y, {
        width: this.contentWidth,
        lineGap: LINE_GAP.field,
      });
  }

  rule(color: string = COLORS.border) {
    const y = this.doc.y;
    this.doc
      .moveTo(this.left, y)
      .lineTo(this.left + this.contentWidth, y)
      .lineWidth(0.6)
      .strokeColor(color)
      .stroke();
  }

  /** Vẽ chữ không làm PDFKit tự sang trang (dùng cho đầu trang, chân trang). */
  fixedText(
    text: string,
    x: number,
    y: number,
    options: PDFKit.Mixins.TextOptions,
  ) {
    const margins = { ...this.doc.page.margins };
    this.doc.page.margins = { top: 0, bottom: 0, left: 0, right: 0 };
    this.doc.text(text, x, y, { lineBreak: false, ...options });
    this.doc.page.margins = margins;
  }

  /** Điền mục lục vào các trang đã chừa sẵn. */
  renderToc(firstPage: number, pageCount: number) {
    let page = firstPage;
    this.doc.switchToPage(page - 1);
    this.doc
      .font(FONT.bold)
      .fontSize(20)
      .fillColor(COLORS.ink)
      .text("Mục lục", this.left, this.doc.page.margins.top, {
        width: this.contentWidth,
      });
    let y = this.doc.y + 16;
    for (const item of this.toc) {
      const lineHeight = item.level === 1 ? 24 : 20;
      if (y + lineHeight > this.bottom && page < firstPage + pageCount - 1) {
        page++;
        this.doc.switchToPage(page - 1);
        y = this.doc.page.margins.top;
      }
      const indent = item.level === 1 ? 0 : 18;
      const width = this.contentWidth - indent - 40;
      this.doc
        .font(item.level === 1 ? FONT.bold : FONT.regular)
        .fontSize(item.level === 1 ? 11.5 : 10.5)
        .fillColor(item.level === 1 ? COLORS.ink : COLORS.inkSoft);
      this.fixedText(item.title, this.left + indent, y, {
        width,
        ellipsis: true,
        goTo: item.destination,
      });
      this.fixedText(String(item.page), this.left + this.contentWidth - 40, y, {
        width: 40,
        align: "right",
        goTo: item.destination,
      });
      y += lineHeight;
    }
  }

  /** Đầu trang (tên cuốn sách), ngày xuất và số trang ở mọi trang trừ trang bìa. */
  decoratePages(runningTitle: string, exportedLabel: string) {
    const { count } = this.doc.bufferedPageRange();
    for (let index = 1; index < count; index++) {
      this.doc.switchToPage(index);
      const { width, height } = this.doc.page;
      const left = this.doc.page.margins.left;
      const contentWidth = width - left - this.doc.page.margins.right;
      this.doc.font(FONT.italic).fontSize(8).fillColor(COLORS.subtle);
      this.fixedText(runningTitle, left + contentWidth * 0.5, 30, {
        width: contentWidth * 0.5,
        align: "right",
        ellipsis: true,
      });
      this.doc
        .moveTo(left, 43)
        .lineTo(left + contentWidth, 43)
        .lineWidth(0.4)
        .strokeColor(COLORS.border)
        .stroke();
      this.doc.font(FONT.italic).fontSize(8).fillColor(COLORS.subtle);
      this.fixedText(exportedLabel, left, 30, {
        width: contentWidth * 0.45,
        ellipsis: true,
      });
      this.doc.font(FONT.regular).fontSize(9).fillColor(COLORS.muted);
      this.fixedText(String(index + 1), left, height - 36, {
        width: contentWidth,
        align: "center",
      });
    }
  }

  finish(): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      this.doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      this.doc.on("end", () => resolve(Buffer.concat(chunks)));
      this.doc.on("error", reject);
      this.doc.end();
    });
  }
}
