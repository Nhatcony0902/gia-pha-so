import type {
  BookPaperSize,
  BookSection,
  ChartDirection,
} from "@family-tree/shared-types";
import {
  capitalize,
  directRelativeLabel,
  directRoleTerm,
  kinshipTerm,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import type { SnapshotRelationship } from "../../ai/tree-snapshot.js";
import {
  layoutChart,
  planCharts,
  type ChartArea,
  type ChartFamily,
  type ChartLayout,
  type ChartMetrics,
  type ChartPlan,
  type PlacedBlock,
} from "../chart-layout.js";
import {
  ordinalWord,
  type BookMember,
  type BookModel,
  type BookPerson,
  type Partner,
} from "../book-model.js";
import {
  deathDateSolar,
  formatDeathDate,
  formatLunar,
  formatPartialDate,
  isCertainlyBefore,
  parentSetKey,
} from "@family-tree/shared-types/person";
import {
  COLORS,
  FONT,
  LINE_GAP,
  MARGIN,
  PAPER_SIZES,
  PdfWriter,
} from "./writer.js";

/** Thông tin chung của dòng họ (trang tổng quan gia phả). */
export type BookTreeInfo = {
  name: string;
  /** Lời giới thiệu. */
  description: string | null;
  originPlace: string | null;
  originStory: string | null;
  clanRules: string | null;
};

export type BookRenderInput = {
  model: BookModel;
  tree: BookTreeInfo;
  paperSize: BookPaperSize;
  maxGenerations: number;
  /** Dọc: trang sơ đồ khổ ngang. Ngang: trang sơ đồ khổ dọc. */
  chartDirection: ChartDirection;
  /** Các phần cần in, theo đúng thứ tự in. */
  sections: BookSection[];
  /** Ảnh đã tải sẵn (JPEG/PNG): theo personId, và "cover" cho ảnh bìa. */
  images: Map<string, Buffer>;
  exportedAt: Date;
  /**
   * Bộ xưng hô của người tạo sách. Sách là của chung dòng họ nên không có "tôi":
   * chỉ đổi từ chỉ quan hệ trực tiếp (vợ/chồng, con trai/con gái). Không có thì dùng chuẩn.
   */
  kinship?: KinshipOverrides;
};

/** Nhánh còn con cháu ở đời cuối: đường bị cắt dài `stub` sau cạnh ô, rồi ghi chú "Xem tiếp ở Hình N". */
const NOTE = { stub: 14, width: 84, fontSize: 7 };

/** Cỡ ô và khoảng cách của sơ đồ. Ô như nhau ở hai hướng, chỉ khoảng cách khác. */
const CHART_BY_DIRECTION: Record<ChartDirection, ChartMetrics> = {
  vertical: {
    direction: "vertical",
    boxWidth: 100,
    boxHeight: 54,
    coupleGap: 8,
    siblingGap: 14,
    generationGap: 30,
    continuationStub: NOTE.stub,
    noteSpace: NOTE.stub + 2 + NOTE.fontSize + 6,
  },
  horizontal: {
    direction: "horizontal",
    boxWidth: 100,
    boxHeight: 54,
    coupleGap: 8,
    siblingGap: 10,
    generationGap: 34,
    continuationStub: NOTE.stub,
    noteSpace: NOTE.stub + 3 + NOTE.width,
  },
};
const CHART = CHART_BY_DIRECTION.vertical;
/** Chỗ cho dòng chú thích "Hình 1. …" dưới mỗi sơ đồ. */
const CAPTION = 24;
/** Chỗ cho đề mục ở đầu mỗi trang sơ đồ. */
const FIGURE_HEADING = 36;
const PHOTO = { width: 58, height: 72, gap: 14 };

type Figure = {
  number: number;
  plan: ChartPlan;
  layout: ChartLayout;
  /** Đề mục ở đầu trang, có trong mục lục. */
  heading: string;
  caption: string;
};

/** Ngày giờ xuất theo giờ Việt Nam, dạng hh:mm dd/mm/yyyy: "14:05 26/11/2026". */
export function exportedLabel(date: Date) {
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("hour")}:${part("minute")} ${part("day")}/${part("month")}/${part("year")}`;
}

const join = (
  values: Array<string | null | undefined | false>,
  separator = ", ",
) => values.filter(Boolean).join(separator);

class BookRenderer {
  private readonly w: PdfWriter;
  private readonly model: BookModel;
  private readonly families = new Map<string, ChartFamily>();
  private readonly figures: Figure[];
  /** Các hình có mặt từng người (cả người trong họ lẫn vợ/chồng). */
  private readonly figuresOf = new Map<string, number[]>();
  /** Hình đầu tiên vẽ các con của một người. */
  private readonly expandedIn = new Map<string, number>();
  /** Trang hồ sơ của từng thành viên. */
  readonly entryPage = new Map<string, number>();
  /** Số trang mà bảng tra tên đã in, để biết có cần vẽ lại khi bảng tra tên đứng trước hồ sơ. */
  readonly usedEntryPage = new Map<string, number | undefined>();

  constructor(
    private readonly input: BookRenderInput,
    private readonly pageHints: Map<string, number>,
  ) {
    this.model = input.model;
    this.w = new PdfWriter(input.paperSize, {
      title: this.bookTitle,
      createdAt: input.exportedAt,
    });
    this.figures = input.sections.includes("charts") ? this.planFigures() : [];
    for (const figure of this.figures) {
      for (const block of figure.layout.blocks)
        for (const id of [block.id, ...block.partners.map((p) => p.id)]) {
          const list = this.figuresOf.get(id) ?? [];
          if (list.at(-1) !== figure.number) list.push(figure.number);
          this.figuresOf.set(id, list);
        }
      for (const link of figure.layout.links)
        if (!this.expandedIn.has(link.parentId))
          this.expandedIn.set(link.parentId, figure.number);
    }
  }

  private get bookTitle() {
    return `Gia phả ${this.input.tree.name}`;
  }

  private get exported() {
    return exportedLabel(this.input.exportedAt);
  }

  private get doc() {
    return this.w.doc;
  }

  private living(person: BookPerson) {
    return this.model.isLiving(person);
  }

  /** Mã trong sách, của người trong họ ("2.1") hoặc dâu/rể ("2.1-1"). */
  private code(id: string) {
    return this.model.codeOf(id);
  }

  private withCode(person: BookPerson) {
    const code = this.code(person.id);
    return code ? `${person.fullName} (${code})` : person.fullName;
  }

  private honorific(person: BookPerson) {
    return person.gender === "MALE"
      ? "ông "
      : person.gender === "FEMALE"
        ? "bà "
        : "";
  }

  private get kinship() {
    return this.input.kinship ?? {};
  }

  /**
   * "Chồng", "Vợ" (hoặc từ của bộ xưng hô người tạo sách). Cặp chưa kết hôn: "Bạn đời".
   * Ly hôn, ly thân ghi riêng ở phần chú thích nên không thêm vào đây.
   */
  private partnerWord(
    person: BookPerson,
    status: SnapshotRelationship["marriageStatus"] = null,
  ) {
    return directRelativeLabel(
      (role, gender) => capitalize(directRoleTerm(this.kinship, role, gender)),
      "SPOUSE",
      person.gender,
      null,
      status === "UNMARRIED" ? status : null,
    );
  }

  /** "vợ/chồng" */
  private get spousesWord() {
    return directRoleTerm(this.kinship, "SPOUSE", "UNKNOWN");
  }

  private years(person: BookPerson) {
    const birth = person.birthDate?.year;
    if (this.living(person)) return birth ? `Sinh ${birth}` : "";
    // Năm dương lịch, để khớp với năm sinh.
    const death = deathDateSolar(person.deathDate)?.year;
    if (!birth && !death) return "";
    return `${birth ?? "?"} – ${death ?? "?"}`;
  }

  render() {
    this.cover();
    const tocPages = this.reserveToc();
    for (const section of this.input.sections) {
      if (section === "intro") this.intro();
      if (section === "charts" && this.figures.length) this.charts();
      if (section === "entries") this.entries();
      if (section === "deaths") this.deaths();
      if (section === "rules" && this.input.tree.clanRules?.trim())
        this.rules();
      if (section === "index") this.index();
    }
    this.w.renderToc(2, tocPages);
    this.w.decoratePages(this.bookTitle, `Ngày xuất: ${this.exported}`);
    return this.w;
  }

  // ── Trang bìa và mục lục ────────────────────────────────────────────────

  private cover() {
    this.w.portraitPage();
    const { doc } = this;
    const { width, height } = doc.page;
    doc
      .rect(26, 26, width - 52, height - 52)
      .lineWidth(1.6)
      .strokeColor(COLORS.accentDeep)
      .stroke();
    doc
      .rect(33, 33, width - 66, height - 66)
      .lineWidth(0.5)
      .strokeColor(COLORS.accent)
      .stroke();
    const left = 70;
    const textWidth = width - 140;
    let y = height * 0.16;
    doc.font(FONT.bold).fontSize(12).fillColor(COLORS.accentDeep);
    doc.text("GIA PHẢ", left, y, {
      width: textWidth,
      align: "center",
      characterSpacing: 5,
    });
    y = doc.y + 18;
    doc.font(FONT.bold).fontSize(30).fillColor(COLORS.ink);
    doc.text(this.input.tree.name, left, y, {
      width: textWidth,
      align: "center",
    });
    y = doc.y + 10;
    if (this.input.tree.originPlace) {
      doc.font(FONT.italic).fontSize(13).fillColor(COLORS.inkSoft);
      doc.text(this.input.tree.originPlace, left, y, {
        width: textWidth,
        align: "center",
      });
      y = doc.y + 6;
    }
    const cover = this.input.images.get("cover");
    if (cover) {
      const boxHeight = height * 0.32;
      try {
        doc.image(cover, left + 30, y + 22, {
          fit: [textWidth - 60, boxHeight],
          align: "center",
          valign: "center",
        });
        y += boxHeight + 34;
      } catch {
        // Ảnh hỏng thì bỏ qua, bìa vẫn in được.
      }
    } else y += 40;
    doc
      .moveTo(width / 2 - 40, y)
      .lineTo(width / 2 + 40, y)
      .lineWidth(1)
      .strokeColor(COLORS.accent)
      .stroke();
    doc.font(FONT.bold).fontSize(11).fillColor(COLORS.ink);
    doc.text(`Ngày xuất: ${this.exported}`, left, height - 104, {
      width: textWidth,
      align: "center",
    });
    doc.font(FONT.italic).fontSize(9.5).fillColor(COLORS.muted);
    doc.text("Tạo từ Gia Phả Số", left, doc.y + 3, {
      width: textWidth,
      align: "center",
    });
  }

  /** Chừa trang cho mục lục; nội dung điền sau khi biết số trang của từng mục. */
  private reserveToc() {
    const generations = this.input.sections.includes("entries")
      ? new Set(this.model.members.map((m) => m.generation)).size
      : 0;
    const lines =
      6 + this.input.sections.length + generations + this.figures.length;
    const perPage = Math.floor((this.doc.page.height - 160) / 21);
    const pages = Math.max(1, Math.ceil(lines / perPage));
    for (let i = 0; i < pages; i++) this.w.portraitPage();
    return pages;
  }

  // ── Lời giới thiệu ──────────────────────────────────────────────────────

  private intro() {
    const { tree } = this.input;
    this.w.sectionTitle("Lời giới thiệu");
    if (tree.description?.trim()) this.w.paragraphs(tree.description);
    if (tree.originStory?.trim() || tree.originPlace?.trim()) {
      this.w.heading("Nguồn gốc dòng họ", { toc: true });
      if (tree.originPlace?.trim()) {
        this.w.labeled("Quê gốc", tree.originPlace.trim());
        this.doc.y += 6;
      }
      if (tree.originStory?.trim()) this.w.paragraphs(tree.originStory);
    }
    this.w.heading("Về cuốn gia phả này", { toc: true });
    const range = this.model.generationRange();
    const rows: Array<[string, string]> = [
      ["Ngày xuất", this.exported],
      ["Số người có hồ sơ", String(this.model.members.length)],
      [`${capitalize(this.spousesWord)} được ghi kèm`, String(this.model.partnerCount())],
      ["Các đời", range ? `Từ đời ${range.from} đến đời ${range.to}` : "—"],
    ];
    for (const [label, value] of rows) this.w.labeled(label, value);
    this.doc.y += 10;
    this.w.muted(
      "Mỗi người trong dòng họ có một mã số dạng đời.thứ tự, ví dụ 2.1 là người đầu tiên của đời thứ hai. " +
        `${capitalize(kinshipTerm(this.kinship, "WIFE"))} hoặc ${kinshipTerm(this.kinship, "HUSBAND")} lấy vào họ có mã theo người trong họ kèm thứ tự, ví dụ 2.1-1 là ${this.spousesWord} thứ nhất của 2.1. Thông tin của họ được ghi trong hồ sơ của người trong họ. ` +
        "Gia phả có thể đã được bổ sung sau ngày xuất, hãy so ngày xuất để biết bản nào mới hơn.",
    );
  }

  // ── Sơ đồ gia phả ───────────────────────────────────────────────────────

  private get horizontalCharts() {
    return this.input.chartDirection === "horizontal";
  }

  private get chartMetrics() {
    return CHART_BY_DIRECTION[this.input.chartDirection];
  }

  /**
   * Trang sơ đồ: sơ đồ dọc (dài theo bề ngang) in khổ ngang, sơ đồ ngang (dài theo bề dọc) in
   * khổ dọc.
   */
  private chartPage() {
    if (this.horizontalCharts) this.w.portraitPage();
    else this.w.landscapePage();
  }

  /** Vùng vẽ của một trang sơ đồ, đã trừ chỗ cho đề mục và chú thích. */
  private chartArea(): ChartArea {
    const [short, long] = [...PAPER_SIZES[this.input.paperSize]].sort(
      (a, b) => a - b,
    );
    const [width, height] = this.horizontalCharts
      ? [short!, long!]
      : [long!, short!];
    return {
      width: width - MARGIN.left - MARGIN.right,
      height: height - MARGIN.top - MARGIN.bottom - FIGURE_HEADING - CAPTION,
    };
  }

  private familyOf = (id: string): ChartFamily => {
    const cached = this.families.get(id);
    if (cached) return cached;
    const family = {
      partnerIds: this.model.partners(id).map((p) => p.person.id),
      groups: this.model.familyGroups(id),
    };
    this.families.set(id, family);
    return family;
  };

  private planFigures(): Figure[] {
    const area = this.chartArea();
    const plans = planCharts(
      this.model.root.id,
      this.familyOf,
      this.input.maxGenerations,
    );
    return plans.map((plan, index) => {
      const root = this.model.memberById.get(plan.rootId)!;
      const to = root.generation + plan.depth - 1;
      const who = `${this.honorific(root.person)}${root.person.fullName} (${root.code})`;
      return {
        number: index + 1,
        plan,
        layout: layoutChart(plan, this.familyOf, area, this.chartMetrics),
        heading: `Đời ${root.generation}–${to}: ${who}`,
        caption: `Hình ${index + 1}. Sơ đồ đời ${root.generation}–${to} từ ${who}`,
      };
    });
  }

  /** Trang mở đầu có chú giải, sau đó mỗi sơ đồ một trang, nằm giữa trang. */
  private charts() {
    this.w.sectionTitle("Sơ đồ gia phả", {
      landscape: !this.horizontalCharts,
    });
    this.chartLegend();
    const area = this.chartArea();
    for (const figure of this.figures) {
      this.chartPage();
      const top = this.doc.page.margins.top;
      this.w.mark(figure.heading, 2);
      this.doc.font(FONT.bold).fontSize(13.5).fillColor(COLORS.accentDeep);
      this.w.fixedText(figure.heading, this.w.left, top, {
        width: this.w.contentWidth,
        ellipsis: true,
      });
      const height = figure.layout.height * figure.layout.scale + CAPTION;
      const free = this.w.bottom - (top + FIGURE_HEADING);
      this.drawFigure(figure, top + FIGURE_HEADING + (free - height) / 2, area);
    }
  }

  private chartLegend() {
    const { doc } = this;
    let x = this.w.left;
    const y = doc.y;
    const swatch = (label: string, color: string, fill: string) => {
      doc.save();
      doc
        .roundedRect(x, y + 1, 16, 10, 2)
        .lineWidth(0.8)
        .fillAndStroke(fill, COLORS.border);
      doc.rect(x, y + 1, 3, 10).fill(color);
      doc.restore();
      doc.font(FONT.regular).fontSize(9.5).fillColor(COLORS.inkSoft);
      this.w.fixedText(label, x + 21, y + 0.5, { width: 140 });
      x += 21 + doc.widthOfString(label) + 16;
    };
    swatch("Nam", COLORS.male, COLORS.surface);
    swatch("Nữ", COLORS.female, COLORS.surface);
    swatch("Chưa rõ giới tính", COLORS.unknown, COLORS.surface);
    doc.y = y + 24;
    const horizontal = this.horizontalCharts;
    const spouses = this.spousesWord;
    const n = this.input.maxGenerations;
    const from = this.model.memberById.get(this.model.root.id)!.generation;
    const firstTo = from + this.figures[0]!.plan.depth - 1;
    const range = (start: number) => `${start}–${start + n - 1}`;
    this.w.heading("Cách đọc sơ đồ");
    this.w.bullets([
      `Mỗi sơ đồ nằm trên một trang riêng và vẽ tối đa ${n} đời.`,
      horizontal
        ? "Các đời xếp từ trái sang phải. Anh chị em xếp từ trên xuống, anh trước em sau."
        : "Các đời xếp từ trên xuống. Anh chị em xếp từ trái sang phải, anh trước em sau.",
      `${capitalize(spouses)} đứng ngay ${horizontal ? "bên dưới" : "bên phải"} người trong họ.`,
      "Mỗi ô ghi mã số, họ tên và năm sinh – năm mất. Mã số có dạng đời.thứ tự, ví dụ 2.1 là người đầu tiên của đời thứ hai.",
      `${capitalize(spouses)} lấy vào họ có mã theo người trong họ kèm thứ tự: 2.1-1 là ${spouses} thứ nhất của 2.1, 2.1-2 là ${spouses} thứ hai.`,
      "Vạch màu ở cạnh trái ô cho biết giới tính: xanh là nam, hồng là nữ, xám là chưa rõ.",
      `Con chung của hai vợ chồng được nối ${horizontal ? "sang" : "xuống"} từ đường nối hai người. Người có nhiều ${spouses}: con với ${spouses} nào thì nối từ đoạn đường dẫn tới ô của ${spouses} đó.`,
    ]);
    this.w.heading("Thứ tự các sơ đồ");
    this.w.bullets([
      `Hình 1 vẽ đầy đủ đời ${from}–${firstTo}, bắt đầu từ tổ tiên đời đầu.`,
      ...(this.figures.length > 1
        ? [
            `Mỗi người ở ${horizontal ? "cột" : "hàng"} cuối của một sơ đồ mà còn con cháu là một nhánh. Từ người đó (hoặc từ đường nối vợ chồng) có một đường ngắn ${horizontal ? "sang phải" : "đi xuống"}, kèm ghi chú "Xem tiếp ở Hình N": con cháu của nhánh này được vẽ tiếp ở Hình N, bắt đầu từ chính người đó.`,
            `Các sơ đồ sau xếp lần lượt theo từng nhánh, anh trước em sau: đời ${range(firstTo)} của nhánh thứ nhất, đời ${range(firstTo)} của nhánh thứ hai…, hết các nhánh đó mới tới các sơ đồ đời ${range(firstTo + n - 1)}.`,
          ]
        : []),
    ]);
    doc.y += 4;
    this.w.labeled("Số sơ đồ", String(this.figures.length));
  }
  private drawFigure(figure: Figure, top: number, area: ChartArea) {
    const { doc } = this;
    const { layout } = figure;
    const { boxWidth: W, boxHeight: H } = CHART;
    const scale = layout.scale;
    const left = this.w.left + (area.width - layout.width * scale) / 2;
    doc.save();
    doc.translate(left, top);
    doc.scale(scale);
    doc.lineWidth(0.9).strokeColor(COLORS.line).undash();
    for (const link of layout.links)
      for (const { from, to } of link.lines)
        doc.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke();
    // Đường hôn nhân: từ người trong họ tới lần lượt từng vợ/chồng (sang phải khi dọc,
    // xuống dưới khi ngang).
    const horizontal = layout.direction === "horizontal";
    doc.lineWidth(1.1).strokeColor(COLORS.accentDeep);
    for (const block of layout.blocks) {
      let previous = { x: block.x, y: block.y };
      for (const partner of block.partners) {
        if (horizontal)
          doc
            .moveTo(previous.x + W / 2, previous.y + H)
            .lineTo(partner.x + W / 2, partner.y)
            .stroke();
        else
          doc
            .moveTo(previous.x + W, previous.y + H / 2)
            .lineTo(partner.x, partner.y + H / 2)
            .stroke();
        previous = partner;
      }
    }
    for (const block of layout.blocks) {
      const elsewhere = block.continuation
        ? this.expandedIn.get(block.id)
        : undefined;
      if (block.continuation && elsewhere !== undefined)
        this.continuation(block.continuation, elsewhere, horizontal);
    }
    for (const block of layout.blocks) {
      const member = this.model.memberById.get(block.id)!;
      this.memberBox(member, block.x, block.y);
      const partners = this.model.partners(block.id);
      block.partners.forEach((placed, index) => {
        const partner = partners.find((p) => p.person.id === placed.id)!;
        this.partnerBox(partner, index, partners.length, placed.x, placed.y);
      });
    }
    doc.restore();
    doc.font(FONT.italic).fontSize(9.5).fillColor(COLORS.inkSoft);
    this.w.fixedText(
      figure.caption,
      this.w.left,
      top + layout.height * scale + 7,
      { width: area.width, align: "center", ellipsis: true },
    );
  }

  private box(person: BookPerson, x: number, y: number, fill: string) {
    const { doc } = this;
    const { boxWidth: W, boxHeight: H } = CHART;
    doc.save();
    doc
      .roundedRect(x, y, W, H, 4)
      .lineWidth(0.8)
      .fillAndStroke(fill, COLORS.border);
    const stripe =
      person.gender === "MALE"
        ? COLORS.male
        : person.gender === "FEMALE"
          ? COLORS.female
          : COLORS.unknown;
    doc.roundedRect(x, y, 3.5, H, 1.5).fill(stripe);
    doc.restore();
  }

  private boxText(
    person: BookPerson,
    label: { text: string; color: string; font: string },
    x: number,
    y: number,
  ) {
    const { doc } = this;
    const textX = x + 8;
    const textW = CHART.boxWidth - 12;
    doc.font(label.font).fontSize(6.6).fillColor(label.color);
    doc.text(label.text, textX, y + 4, {
      width: textW,
      height: 9,
      ellipsis: true,
    });
    doc.font(FONT.bold).fontSize(8.2).fillColor(COLORS.ink);
    doc.text(person.fullName, textX, y + 12, {
      width: textW,
      height: 20,
      ellipsis: true,
      lineGap: -0.5,
    });
    doc.font(FONT.regular).fontSize(7).fillColor(COLORS.muted);
    doc.text(this.years(person), textX, y + 32, {
      width: textW,
      height: 9,
      ellipsis: true,
    });
  }

  private memberBox(member: BookMember, x: number, y: number) {
    this.box(member.person, x, y, COLORS.surface);
    this.boxText(
      member.person,
      { text: member.code, color: COLORS.accentDeep, font: FONT.bold },
      x,
      y,
    );
  }

  /**
   * Nhánh còn con cháu ở đời cuối: đường nối về phía đời con (từ giữa đường vợ chồng, như khi có
   * con) dừng giữa chừng, ghi chú "Xem tiếp ở Hình N" ở đầu đường: bên dưới khi dọc, bên phải
   * khi ngang.
   */
  private continuation(
    continuation: NonNullable<PlacedBlock["continuation"]>,
    figureNumber: number,
    horizontal: boolean,
  ) {
    const { doc } = this;
    doc.save();
    doc.lineWidth(0.9).strokeColor(COLORS.line).undash();
    for (const { from, to } of continuation.lines)
      doc.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke();
    doc.restore();
    const { x, y } = continuation.label;
    const note = `Xem tiếp ở Hình ${figureNumber}`;
    doc.font(FONT.bold).fontSize(NOTE.fontSize).fillColor(COLORS.accentDeep);
    // Có `height` để PDFKit không tự sang trang khi toạ độ (chưa thu nhỏ) vượt cỡ trang.
    if (horizontal)
      doc.text(note, x + 3, y - NOTE.fontSize * 0.7, {
        width: NOTE.width,
        height: NOTE.fontSize + 4,
        ellipsis: true,
      });
    else
      doc.text(note, x - NOTE.width / 2, y + 2, {
        width: NOTE.width,
        height: NOTE.fontSize + 4,
        align: "center",
        ellipsis: true,
      });
  }

  private partnerBox(
    partner: Partner,
    index: number,
    total: number,
    x: number,
    y: number,
  ) {
    const { person, status } = partner;
    // Cùng màu nền với người trong họ; chỉ vạch màu bên trái theo giới tính.
    this.box(person, x, y, COLORS.surface);
    const word =
      status === "CO_PARENT"
        ? "Có con chung"
        : `${this.partnerWord(person, status)}${total > 1 ? ` ${index + 1}` : ""}`;
    const note =
      status === "DIVORCED"
        ? "đã ly hôn"
        : status === "SEPARATED"
          ? "ly thân"
          : null;
    this.boxText(
      person,
      {
        text: join([this.code(person.id), word, note], " · "),
        color: COLORS.accentDeep,
        font: FONT.italic,
      },
      x,
      y,
    );
  }

  // ── Hồ sơ từng người ────────────────────────────────────────────────────

  private entries() {
    this.w.sectionTitle("Hồ sơ từng người");
    this.w.muted(
      "Hồ sơ xếp theo đời, trong mỗi đời theo mã số. Số trong ngoặc là mã của người đó trong cuốn gia phả.",
    );
    this.doc.y += 6;
    let generation: number | null = null;
    for (const member of this.model.members) {
      if (member.generation !== generation) {
        generation = member.generation;
        this.w.heading(`Đời thứ ${generation}`, { toc: true });
      }
      this.entry(member);
    }
  }

  private relationLine(member: BookMember) {
    const { person } = member;
    const parents = this.model.graph
      .parentsOf(person.id)
      .map((edge) => ({ edge, person: this.model.byId.get(edge.personId)! }))
      .sort(
        (a, b) =>
          Number(b.person.gender === "MALE") -
          Number(a.person.gender === "MALE"),
      );
    if (!parents.length)
      return member.generation === 1 ? "Tổ tiên đời đầu của dòng họ." : null;
    const main =
      parents.find(({ person: p }) => this.model.memberById.has(p.id)) ??
      parents[0]!;
    // Thứ tự con tính trong cùng cặp cha mẹ (con với mỗi vợ/chồng đánh số từ 1).
    const parentsKey = (id: string) =>
      parentSetKey(this.model.graph.parentsOf(id).map((edge) => edge.personId));
    const ownKey = parentsKey(person.id);
    const siblings = this.model
      .sortedChildren(main.person.id)
      .filter(({ person: s }) => parentsKey(s.id) === ownKey);
    const gender = capitalize(directRoleTerm(this.kinship, "CHILD", person.gender));
    let ordinal: string | null = null;
    if (siblings.length === 1) ordinal = "duy nhất";
    else if (main.edge.birthOrder !== null)
      ordinal = ordinalWord(main.edge.birthOrder);
    else if (
      // Chỉ suy ra thứ tự từ ngày sinh khi chắc chắn ai sinh trước ai ("1978" và "05/1978" thì chưa rõ).
      siblings.every(
        ({ person: s }, index) =>
          s.birthDate &&
          (index === 0 ||
            isCertainlyBefore(siblings[index - 1]!.person.birthDate!, s.birthDate)),
      )
    )
      ordinal = ordinalWord(
        siblings.findIndex(({ person: s }) => s.id === person.id) + 1,
      );
    const adoptive = parents.some(({ edge }) => edge.kind === "ADOPTIVE");
    const names = parents
      .map(({ person: p }) => `${this.honorific(p)}${this.withCode(p)}`)
      .join(" và ");
    const head =
      ordinal === "duy nhất"
        ? `${gender} duy nhất`
        : ordinal
          ? `${gender}, con ${ordinal}`
          : gender;
    return `${head}${adoptive ? " (con nuôi)" : ""} của ${names}.`;
  }

  private dateLine(person: BookPerson, kind: "birth" | "death") {
    const place = kind === "birth" ? person.birthPlace : person.deathPlace;
    // "12/03/1905", "03/1905" hoặc "1905", theo phần đã biết. Ngày mất âm lịch: "12/02/1988 âm lịch".
    const text =
      kind === "birth"
        ? formatPartialDate(person.birthDate)
        : formatDeathDate(person.deathDate);
    const at = place?.trim() ? `tại ${place.trim()}` : null;
    if (!text && !at) return null;
    return join([text, at], " ");
  }

  private spouseLine(spouse: BookPerson, status: string | null) {
    const years = this.years(spouse).replace(/^Sinh/, "sinh");
    const parts = [this.withCode(spouse), years ? `(${years})` : null];
    const extra: string[] = [];
    if (status === "DIVORCED") extra.push("đã ly hôn");
    if (status === "SEPARATED") extra.push("ly thân");
    if (spouse.hometown) extra.push(`quê ${spouse.hometown}`);
    if (spouse.occupation)
      extra.push(spouse.occupation.toLocaleLowerCase("vi"));
    const lunar = this.model.lunarDeathDate(spouse);
    if (lunar)
      extra.push(`giỗ ${formatLunar(lunar.day, lunar.month, lunar.leap)}`);
    if (spouse.burialPlace) extra.push(`an táng tại ${spouse.burialPlace}`);
    return `${join(parts, " ")}${extra.length ? `, ${extra.join(", ")}` : ""}.`;
  }

  private childrenLines(member: BookMember) {
    const id = member.person.id;
    const groups = new Map<string, { label: string | null; names: string[] }>();
    for (const { person: child } of this.model.sortedChildren(id)) {
      const otherParent = this.model.graph
        .parentsOf(child.id)
        .map((edge) => this.model.byId.get(edge.personId)!)
        .find((p) => p.id !== id);
      const key = otherParent?.id ?? "";
      const group = groups.get(key) ?? {
        label: otherParent
          ? `Với ${this.honorific(otherParent)}${otherParent.fullName}`
          : null,
        names: [],
      };
      group.names.push(this.withCode(child));
      groups.set(key, group);
    }
    const showLabels =
      groups.size > 1 || (this.model.spouses(id).length > 1 && !groups.has(""));
    return [...groups.values()].map((group) =>
      showLabels && group.label
        ? `${group.label}: ${group.names.join(", ")}.`
        : `${group.names.join(", ")}.`,
    );
  }

  private entry(member: BookMember) {
    const { doc } = this;
    const { person } = member;
    const photo = this.input.images.get(person.id);
    this.w.ensureSpace(photo ? PHOTO.height + 30 : 80);
    const startPage = this.w.pageNumber;
    this.entryPage.set(person.id, startPage);
    const startY = doc.y + 4;
    const x = this.w.left + (photo ? PHOTO.width + PHOTO.gap : 0);
    const width = this.w.contentWidth - (photo ? PHOTO.width + PHOTO.gap : 0);
    if (photo) {
      doc.save();
      try {
        doc
          .roundedRect(this.w.left, startY, PHOTO.width, PHOTO.height, 3)
          .clip();
        doc.image(photo, this.w.left, startY, {
          cover: [PHOTO.width, PHOTO.height],
          align: "center",
          valign: "center",
        });
      } catch {
        // Ảnh hỏng thì in hồ sơ không kèm ảnh.
      } finally {
        doc.restore();
      }
    }
    doc.y = startY;
    doc
      .font(FONT.bold)
      .fontSize(11)
      .fillColor(COLORS.accentDeep)
      .text(`${member.code}  `, x, doc.y, { width, continued: true })
      .fontSize(12.5)
      .fillColor(COLORS.ink)
      .text(person.fullName, { continued: Boolean(person.preferredName) });
    if (person.preferredName)
      doc
        .font(FONT.italic)
        .fontSize(10.5)
        .fillColor(COLORS.inkSoft)
        .text(`  (${person.preferredName})`);
    const relation = this.relationLine(member);
    if (relation)
      doc
        .font(FONT.italic)
        .fontSize(9.8)
        .fillColor(COLORS.muted)
        .text(relation, x, doc.y + 1, { width, lineGap: LINE_GAP.field });
    doc.y += 3;
    const field = (label: string, value: string | null | undefined) => {
      if (value?.trim()) this.w.labeled(label, value.trim(), x, width);
    };
    field("Danh xưng", person.title);
    field("Sinh", this.dateLine(person, "birth"));
    field("Mất", this.dateLine(person, "death"));
    const lunar = this.model.lunarDeathDate(person);
    if (lunar)
      field("Ngày giỗ", formatLunar(lunar.day, lunar.month, lunar.leap));
    field("Nơi an táng", person.burialPlace);
    field("Quê quán", person.hometown);
    field("Nghề nghiệp", person.occupation);
    for (const { person: spouse, edge } of this.model.spouses(person.id))
      field(
        this.partnerWord(spouse, edge.status),
        this.spouseLine(spouse, edge.status),
      );
    const children = this.childrenLines(member);
    if (children.length === 1) field("Con", children[0]);
    else if (children.length > 1) {
      doc
        .font(FONT.bold)
        .fontSize(10)
        .fillColor(COLORS.inkSoft)
        .text("Con:", x, doc.y, { width, lineGap: LINE_GAP.field });
      for (const line of children)
        doc
          .font(FONT.regular)
          .fontSize(10)
          .fillColor(COLORS.ink)
          .text(`– ${line}`, x + 10, doc.y, {
            width: width - 10,
            lineGap: LINE_GAP.field,
          });
    }
    if (person.biography?.trim()) {
      doc.y += 2;
      doc
        .font(FONT.bold)
        .fontSize(10)
        .fillColor(COLORS.inkSoft)
        .text("Tiểu sử", x, doc.y, { width });
      doc
        .font(FONT.regular)
        .fontSize(10)
        .fillColor(COLORS.ink)
        .text(person.biography.trim(), x, doc.y + 1, {
          width,
          align: "justify",
          lineGap: LINE_GAP.body,
        });
    }
    if (
      photo &&
      this.w.pageNumber === startPage &&
      doc.y < startY + PHOTO.height
    )
      doc.y = startY + PHOTO.height;
    doc.y += 8;
    this.w.rule();
    doc.y += 8;
  }

  // ── Ngày mất ────────────────────────────────────────────────────────────

  private deaths() {
    const rows = this.model.deathRows();
    this.w.sectionTitle("Ngày mất và nơi an táng");
    const columns = [
      { title: "Âm lịch", width: 92 },
      { title: "Dương lịch", width: 76 },
      { title: "Họ tên", width: 0.5 },
      { title: "Nơi an táng", width: 0.5 },
    ];
    const fixed = columns.reduce(
      (sum, c) => sum + (c.width > 1 ? c.width : 0),
      0,
    );
    const flexible = this.w.contentWidth - fixed;
    const widths = columns.map((c) =>
      c.width > 1 ? c.width : c.width * flexible,
    );
    const header = () =>
      this.tableRow(
        columns.map((c) => c.title),
        widths,
        { header: true },
      );
    header();
    let month: string | null = null;
    for (const row of rows) {
      const key = `${row.lunar.month}${row.lunar.leap ? " nhuận" : ""}`;
      if (key !== month) {
        month = key;
        if (this.doc.y + 40 > this.w.bottom) {
          this.w.portraitPage();
          header();
        }
        this.doc.font(FONT.bold).fontSize(9.5).fillColor(COLORS.accentDeep);
        this.doc.text(`Tháng ${key}`, this.w.left + 5, this.doc.y + 5, {
          width: this.w.contentWidth,
        });
        this.doc.y += 2;
      }
      const lunar = `${row.lunar.day}/${row.lunar.month}/${row.lunar.year}${row.lunar.leap ? " (nhuận)" : ""}`;
      const solar = formatPartialDate(deathDateSolar(row.person.deathDate)) ?? "–";
      this.tableRow(
        [
          lunar,
          solar,
          row.code
            ? `${row.code}. ${row.person.fullName}`
            : row.person.fullName,
          row.person.burialPlace?.trim() ?? "",
        ],
        widths,
        { onBreak: header },
      );
    }
  }

  private tableRow(
    cells: string[],
    widths: number[],
    options: { header?: boolean; onBreak?: () => void } = {},
  ) {
    const { doc } = this;
    const font = options.header ? FONT.bold : FONT.regular;
    const size = options.header ? 9.3 : 9.5;
    doc.font(font).fontSize(size);
    const height =
      Math.max(
        ...cells.map((cell, i) =>
          doc.heightOfString(cell || " ", { width: widths[i]! - 10 }),
        ),
      ) + 9;
    if (doc.y + height > this.w.bottom) {
      this.w.portraitPage();
      options.onBreak?.();
    }
    const y = doc.y;
    if (options.header)
      doc
        .rect(this.w.left, y, this.w.contentWidth, height)
        .fill(COLORS.surfaceSoft);
    let x = this.w.left;
    cells.forEach((cell, i) => {
      doc
        .font(font)
        .fontSize(size)
        .fillColor(options.header ? COLORS.inkSoft : COLORS.ink)
        .text(cell, x + 5, y + 4.5, { width: widths[i]! - 10 });
      x += widths[i]!;
    });
    doc
      .moveTo(this.w.left, y + height)
      .lineTo(this.w.left + this.w.contentWidth, y + height)
      .lineWidth(0.4)
      .strokeColor(COLORS.border)
      .stroke();
    doc.y = y + height;
    doc.x = this.w.left;
  }

  private rules() {
    this.w.sectionTitle("Quy ước của dòng họ");
    this.w.paragraphs(this.input.tree.clanRules!);
  }

  // ── Bảng tra tên ────────────────────────────────────────────────────────

  private index() {
    this.w.sectionTitle("Bảng tra tên");
    const withEntries = this.input.sections.includes("entries");
    const givenName = (name: string) => name.trim().split(/\s+/).at(-1) ?? name;
    const rows = this.model.bookPersons().map(({ person, entryOf }) => {
      const code = this.code(person.id);
      let page: number | undefined;
      if (withEntries) {
        page =
          this.entryPage.get(entryOf.person.id) ??
          this.pageHints.get(entryOf.person.id);
        this.usedEntryPage.set(entryOf.person.id, page);
      }
      const refs = [
        ...(this.figuresOf.get(person.id) ?? []).map((n) => `h.${n}`),
        ...(page ? [`tr.${page}`] : []),
      ];
      return {
        name: person.fullName,
        label: code ? `${code}. ${person.fullName}` : person.fullName,
        refs: refs.join(", "),
      };
    });
    rows.sort(
      (a, b) =>
        givenName(a.name).localeCompare(givenName(b.name), "vi") ||
        a.name.localeCompare(b.name, "vi"),
    );
    const { doc } = this;
    const gap = 24;
    const columnWidth = (this.w.contentWidth - gap) / 2;
    const lineGap = 5;
    let column = 0;
    let top = doc.y;
    let y = top;
    doc.font(FONT.regular).fontSize(9.5);
    for (const row of rows) {
      const refWidth = Math.min(
        doc.widthOfString(row.refs) + 2,
        columnWidth * 0.5,
      );
      const labelWidth = columnWidth - refWidth - 8;
      const height =
        Math.max(
          doc.heightOfString(row.label, { width: labelWidth }),
          row.refs ? doc.heightOfString(row.refs, { width: refWidth }) : 0,
        ) + lineGap;
      if (y + height > this.w.bottom) {
        if (column === 0) {
          column = 1;
          y = top;
        } else {
          this.w.portraitPage();
          doc.font(FONT.regular).fontSize(9.5);
          column = 0;
          top = doc.page.margins.top;
          y = top;
        }
      }
      const x = this.w.left + column * (columnWidth + gap);
      doc.fillColor(COLORS.ink).text(row.label, x, y, { width: labelWidth });
      if (row.refs)
        doc
          .fillColor(COLORS.muted)
          .text(row.refs, x + columnWidth - refWidth, y, {
            width: refWidth,
            align: "right",
          });
      y += height;
    }
    doc.y = y;
  }
}

/**
 * Vẽ cả cuốn gia phả, trả về file PDF và số trang. Bảng tra tên đứng trước phần hồ sơ thì chưa biết
 * số trang của hồ sơ, nên vẽ lại với số trang của lần trước cho tới khi khớp (tối đa ba lần).
 */
export async function renderBook(input: BookRenderInput) {
  let hints = new Map<string, number>();
  let renderer = new BookRenderer(input, hints);
  let writer = renderer.render();
  for (let pass = 1; pass < 3; pass++) {
    const stale = [...renderer.usedEntryPage].some(
      ([id, page]) => renderer.entryPage.get(id) !== page,
    );
    if (!stale) break;
    writer.doc.end();
    hints = new Map(renderer.entryPage);
    renderer = new BookRenderer(input, hints);
    writer = renderer.render();
  }
  const pageCount = writer.doc.bufferedPageRange().count;
  const buffer = await writer.finish();
  return { buffer, pageCount };
}
