import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, HttpException, PayloadTooLargeException } from "@nestjs/common";
import {
  ARCHIVE_LIMITS,
  DOCUMENT_FORMATS,
  DOCUMENT_MAX_BYTES,
  IMAGE_FORMATS,
  IMAGE_MAX_BYTES,
  VIDEO_FORMATS,
  VIDEO_MAX_BYTES,
  assertMediaMeta,
  assertUploadedTo,
  canOpenInline,
  cleanFileName,
  cleanText,
  extensionOf,
  folderOf,
  inspectDocument,
  thumbnailOf,
} from "../asset-rules.js";
import {
  assetPermissions,
  isProfileOwner,
  meViewer,
  publicAssetFilter,
  type AssetViewer,
} from "../asset-view.js";

const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

const rejectsWith = (fn: () => unknown, code: string, type: new (...args: never[]) => HttpException) =>
  assert.throws(fn, (error) => error instanceof type && codeOf(error) === code);

const bytes = (...values: number[]) => Buffer.from(values);
const withHead = (head: Buffer | string, size = 32) => {
  const start = typeof head === "string" ? Buffer.from(head, "latin1") : head;
  return Buffer.concat([start, Buffer.alloc(Math.max(0, size - start.length), 0x20)]);
};
const OLE = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const ZIP = bytes(0x50, 0x4b, 0x03, 0x04);
const EMPTY_ZIP = bytes(0x50, 0x4b, 0x05, 0x06);

describe("giới hạn dung lượng và định dạng ảnh, video", () => {
  it("ảnh tối đa 10 MB, video 20 MB, tài liệu 10 MB", () => {
    assert.equal(IMAGE_MAX_BYTES, 10 * 1024 * 1024);
    assert.equal(VIDEO_MAX_BYTES, 20 * 1024 * 1024);
    assert.equal(DOCUMENT_MAX_BYTES, 10 * 1024 * 1024);
    assert.deepEqual(ARCHIVE_LIMITS, {
      imageBytes: IMAGE_MAX_BYTES,
      videoBytes: VIDEO_MAX_BYTES,
      documentBytes: DOCUMENT_MAX_BYTES,
      imageFormats: IMAGE_FORMATS,
      videoFormats: VIDEO_FORMATS,
      documentFormats: DOCUMENT_FORMATS,
    });
  });

  it("danh sách định dạng cho phép", () => {
    assert.deepEqual(IMAGE_FORMATS, ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "avif", "bmp", "tiff"]);
    assert.deepEqual(VIDEO_FORMATS, ["mp4", "mov", "webm", "m4v", "3gp"]);
    assert.deepEqual(DOCUMENT_FORMATS, [
      "pdf",
      "doc",
      "docx",
      "xls",
      "xlsx",
      "ppt",
      "pptx",
      "odt",
      "ods",
      "odp",
      "rtf",
      "txt",
      "csv",
      "zip",
    ]);
  });

  it("ảnh đúng 10 MB được nhận, hơn 1 byte bị chặn", () => {
    assertMediaMeta("IMAGE", { bytes: IMAGE_MAX_BYTES, format: "jpg" });
    rejectsWith(
      () => assertMediaMeta("IMAGE", { bytes: IMAGE_MAX_BYTES + 1, format: "jpg" }),
      "ASSET_TOO_LARGE",
      PayloadTooLargeException,
    );
  });

  it("video đúng 20 MB được nhận, hơn 1 byte bị chặn", () => {
    assertMediaMeta("VIDEO", { bytes: VIDEO_MAX_BYTES, format: "mp4" });
    rejectsWith(
      () => assertMediaMeta("VIDEO", { bytes: VIDEO_MAX_BYTES + 1, format: "mp4" }),
      "ASSET_TOO_LARGE",
      PayloadTooLargeException,
    );
  });

  it("định dạng không phân biệt hoa thường; sai loại thì bị chặn", () => {
    assertMediaMeta("IMAGE", { format: "PNG" });
    assertMediaMeta("VIDEO", { format: "MoV" });
    rejectsWith(() => assertMediaMeta("IMAGE", { format: "mp4" }), "ASSET_FORMAT_NOT_ALLOWED", BadRequestException);
    rejectsWith(() => assertMediaMeta("VIDEO", { format: "gif" }), "ASSET_FORMAT_NOT_ALLOWED", BadRequestException);
    rejectsWith(() => assertMediaMeta("IMAGE", { format: "svg" }), "ASSET_FORMAT_NOT_ALLOWED", BadRequestException);
  });

  it("thiếu dung lượng hoặc định dạng thì bỏ qua phần kiểm tra đó", () => {
    assertMediaMeta("IMAGE", {});
    assertMediaMeta("VIDEO", { bytes: null, format: null });
    assertMediaMeta("IMAGE", { bytes: 0, format: "" });
  });
});

describe("inspectDocument: kiểm tra nội dung tài liệu theo phần mở rộng", () => {
  it("PDF phải bắt đầu bằng %PDF-", () => {
    assert.deepEqual(inspectDocument("gia-pha.pdf", withHead("%PDF-1.7")), {
      format: "pdf",
      mimeType: "application/pdf",
    });
    rejectsWith(() => inspectDocument("gia-pha.pdf", withHead("%PDF")), "ASSET_CONTENT_MISMATCH", BadRequestException);
    rejectsWith(() => inspectDocument("gia-pha.pdf", withHead(ZIP)), "ASSET_CONTENT_MISMATCH", BadRequestException);
  });

  it("doc, xls, ppt cần phần đầu OLE", () => {
    assert.deepEqual(inspectDocument("a.doc", withHead(OLE)), { format: "doc", mimeType: "application/msword" });
    assert.deepEqual(inspectDocument("a.xls", withHead(OLE)), { format: "xls", mimeType: "application/vnd.ms-excel" });
    assert.deepEqual(inspectDocument("a.ppt", withHead(OLE)), {
      format: "ppt",
      mimeType: "application/vnd.ms-powerpoint",
    });
    rejectsWith(() => inspectDocument("a.doc", withHead(OLE.subarray(0, 7))), "ASSET_CONTENT_MISMATCH", BadRequestException);
    rejectsWith(() => inspectDocument("a.doc", OLE.subarray(0, 4)), "ASSET_CONTENT_MISMATCH", BadRequestException);
    rejectsWith(() => inspectDocument("a.xls", withHead("%PDF-")), "ASSET_CONTENT_MISMATCH", BadRequestException);
  });

  it("docx, xlsx, pptx, odt, ods, odp, zip cần phần đầu ZIP (kể cả ZIP rỗng)", () => {
    const expected: Record<string, string> = {
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      odt: "application/vnd.oasis.opendocument.text",
      ods: "application/vnd.oasis.opendocument.spreadsheet",
      odp: "application/vnd.oasis.opendocument.presentation",
      zip: "application/zip",
    };
    for (const [format, mimeType] of Object.entries(expected)) {
      assert.deepEqual(inspectDocument(`tai-lieu.${format}`, withHead(ZIP)), { format, mimeType });
      assert.deepEqual(inspectDocument(`tai-lieu.${format}`, withHead(EMPTY_ZIP)), { format, mimeType });
      rejectsWith(
        () => inspectDocument(`tai-lieu.${format}`, withHead(OLE)),
        "ASSET_CONTENT_MISMATCH",
        BadRequestException,
      );
    }
    rejectsWith(
      () => inspectDocument("a.docx", withHead(bytes(0x50, 0x4b, 0x07, 0x08))),
      "ASSET_CONTENT_MISMATCH",
      BadRequestException,
    );
  });

  it("RTF phải bắt đầu bằng {\\rtf", () => {
    assert.deepEqual(inspectDocument("a.rtf", withHead("{\\rtf1\\ansi")), { format: "rtf", mimeType: "application/rtf" });
    rejectsWith(() => inspectDocument("a.rtf", withHead("rtf1")), "ASSET_CONTENT_MISMATCH", BadRequestException);
  });

  it("txt, csv nhận văn bản UTF-8", () => {
    assert.deepEqual(inspectDocument("ghi-chu.txt", Buffer.from("Gia phả họ Lê\nđời thứ nhất", "utf8")), {
      format: "txt",
      mimeType: "text/plain",
    });
    assert.deepEqual(inspectDocument("danh-sach.csv", Buffer.from("ten,nam\nAn,1990", "utf8")), {
      format: "csv",
      mimeType: "text/csv",
    });
  });

  it("txt, csv có byte NUL hoặc phần đầu MZ, ELF thì bị chặn", () => {
    rejectsWith(() => inspectDocument("a.txt", bytes(0x61, 0x00, 0x62)), "ASSET_CONTENT_MISMATCH", BadRequestException);
    rejectsWith(() => inspectDocument("a.txt", withHead("MZ\x90")), "ASSET_CONTENT_MISMATCH", BadRequestException);
    rejectsWith(
      () => inspectDocument("a.csv", withHead(bytes(0x7f, 0x45, 0x4c, 0x46))),
      "ASSET_CONTENT_MISMATCH",
      BadRequestException,
    );
  });

  it("txt chỉ soi 4096 byte đầu để tìm byte NUL", () => {
    const late = Buffer.concat([Buffer.alloc(4096, 0x61), bytes(0x00)]);
    assert.equal(inspectDocument("a.txt", late).format, "txt");
    const early = Buffer.concat([Buffer.alloc(4095, 0x61), bytes(0x00)]);
    rejectsWith(() => inspectDocument("a.txt", early), "ASSET_CONTENT_MISMATCH", BadRequestException);
  });

  it("tệp trống bị chặn", () => {
    rejectsWith(() => inspectDocument("a.pdf", Buffer.alloc(0)), "ASSET_EMPTY", BadRequestException);
    rejectsWith(() => inspectDocument("a.txt", Buffer.alloc(0)), "ASSET_EMPTY", BadRequestException);
  });

  it("phần mở rộng lạ, ảnh, video hoặc không có phần mở rộng thì bị chặn trước khi xét nội dung", () => {
    for (const name of ["virus.exe", "anh.jpg", "phim.mp4", "khong-duoi", "a.pdf.", ""])
      rejectsWith(() => inspectDocument(name, withHead("%PDF-")), "ASSET_FORMAT_NOT_ALLOWED", BadRequestException);
    rejectsWith(() => inspectDocument("virus.exe", Buffer.alloc(0)), "ASSET_FORMAT_NOT_ALLOWED", BadRequestException);
  });

  it("phần mở rộng không phân biệt hoa thường", () => {
    assert.deepEqual(inspectDocument("BAO CAO.PDF", withHead("%PDF-1.4")), { format: "pdf", mimeType: "application/pdf" });
    assert.equal(inspectDocument("  Sổ.Docx  ", withHead(ZIP)).format, "docx");
  });

  it("tài liệu vượt 10 MB bị chặn", () => {
    const big = Buffer.alloc(DOCUMENT_MAX_BYTES + 1, 0x20);
    big.write("%PDF-", 0, "latin1");
    rejectsWith(() => inspectDocument("lon.pdf", big), "ASSET_TOO_LARGE", PayloadTooLargeException);
    const exact = big.subarray(0, DOCUMENT_MAX_BYTES);
    assert.equal(inspectDocument("vua.pdf", exact).format, "pdf");
  });

  it("extensionOf lấy phần sau dấu chấm cuối, tối đa 10 ký tự chữ số", () => {
    assert.equal(extensionOf("a.b.TXT"), "txt");
    assert.equal(extensionOf("khong-duoi"), "");
    assert.equal(extensionOf("a.abcdefghijk"), "");
    assert.equal(extensionOf("a.tar-gz"), "");
  });

  it("chỉ PDF, txt, csv được mở trực tiếp trên trình duyệt", () => {
    assert.equal(canOpenInline("application/pdf"), true);
    assert.equal(canOpenInline("text/plain"), true);
    assert.equal(canOpenInline("text/csv"), true);
    assert.equal(canOpenInline("application/msword"), false);
    assert.equal(canOpenInline(null), false);
  });
});

describe("assertUploadedTo: tệp phải nằm đúng tài khoản và thư mục Cloudinary", () => {
  const options: Parameters<typeof assertUploadedTo>[1] = {
    cloudName: "giapha",
    resourceType: "image",
    folder: "gia-pha-so/trees/t1/archive",
  };
  const url = "https://res.cloudinary.com/giapha/image/upload/v1/gia-pha-so/trees/t1/archive/abc.jpg";
  const publicId = "gia-pha-so/trees/t1/archive/abc";
  const invalid = (input: { url: string; publicId: string }, opts = options) =>
    rejectsWith(() => assertUploadedTo(input, opts), "ASSET_UPLOAD_INVALID", BadRequestException);

  it("đúng tài khoản, loại tài nguyên và thư mục thì qua", () => {
    assertUploadedTo({ url, publicId }, options);
  });

  it("sai tài khoản cloud, sai loại tài nguyên hoặc không phải https Cloudinary thì bị chặn", () => {
    invalid({ url: url.replace("/giapha/", "/khac/"), publicId });
    invalid({ url, publicId }, { ...options, resourceType: "video" });
    invalid({ url: url.replace("https://", "http://"), publicId });
    invalid({ url: "https://evil.example/giapha/image/upload/abc.jpg", publicId });
  });

  it("publicId ngoài thư mục hoặc chỉ trùng tiền tố tên thư mục thì bị chặn", () => {
    invalid({ url, publicId: "gia-pha-so/trees/t2/archive/abc" });
    invalid({ url, publicId: "gia-pha-so/trees/t1/archive2/abc" });
    invalid({ url, publicId: "gia-pha-so/trees/t1/archive" });
  });

  it("publicId chứa .. bị chặn", () => {
    invalid({ url, publicId: "gia-pha-so/trees/t1/archive/../../t2/archive/abc" });
    invalid({ url, publicId: "gia-pha-so/trees/t1/archive/a..b" });
  });
});

describe("folderOf: thư mục tải lên theo phạm vi", () => {
  it("mỗi phạm vi có thư mục riêng", () => {
    assert.equal(folderOf({ source: "ARCHIVE", treeId: "t1" }), "gia-pha-so/trees/t1/archive");
    assert.equal(folderOf({ source: "EVENT", treeId: "t1", eventId: "e1" }), "family-tree/t1/events/e1");
    assert.equal(folderOf({ source: "PROFILE", personId: "p1" }), "gia-pha-so/members/p1");
    assert.equal(folderOf({ source: "PROFILE", ownerUserId: "u1" }), "gia-pha-so/users/u1");
  });
});

describe("thumbnailOf: ảnh thu nhỏ", () => {
  const asset = (kind: string, url: string, extra: Partial<{ isPrivate: boolean; linkImageUrl: string | null }> = {}) => ({
    kind,
    url,
    isPrivate: false,
    linkImageUrl: null,
    ...extra,
  });
  const cloud = "https://res.cloudinary.com/giapha/image/upload/v1/a/b.png";
  const video = "https://res.cloudinary.com/giapha/video/upload/v1/a/clip.mp4";

  it("tệp riêng tư không có ảnh thu nhỏ", () => {
    assert.equal(thumbnailOf(asset("IMAGE", cloud, { isPrivate: true })), null);
    assert.equal(thumbnailOf(asset("VIDEO", video, { isPrivate: true })), null);
  });

  it("liên kết dùng ảnh xem trước của trang, kể cả khi riêng tư", () => {
    assert.equal(
      thumbnailOf(asset("LINK", "https://example.com/bai", { linkImageUrl: "https://example.com/og.jpg" })),
      "https://example.com/og.jpg",
    );
    assert.equal(thumbnailOf(asset("LINK", "https://example.com/bai")), null);
    assert.equal(
      thumbnailOf(asset("LINK", "https://example.com/bai", { isPrivate: true, linkImageUrl: "https://example.com/og.jpg" })),
      "https://example.com/og.jpg",
    );
  });

  it("ảnh Wikimedia rộng hơn 500px được thu về 500px, nhỏ hơn thì giữ nguyên", () => {
    const base = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Nha_tho_ho.jpg/";
    assert.equal(thumbnailOf(asset("IMAGE", `${base}1280px-Nha_tho_ho.jpg`)), `${base}500px-Nha_tho_ho.jpg`);
    assert.equal(thumbnailOf(asset("IMAGE", `${base}500px-Nha_tho_ho.jpg`)), `${base}500px-Nha_tho_ho.jpg`);
    assert.equal(thumbnailOf(asset("IMAGE", `${base}320px-Nha_tho_ho.jpg`)), `${base}320px-Nha_tho_ho.jpg`);
    assert.equal(thumbnailOf(asset("IMAGE", "https://upload.wikimedia.org/wikipedia/commons/a/ab/Nha_tho_ho.jpg")), null);
  });

  it("ảnh Cloudinary thêm phép cắt 480x480, video lấy khung đầu dạng jpg", () => {
    assert.equal(
      thumbnailOf(asset("IMAGE", cloud)),
      "https://res.cloudinary.com/giapha/image/upload/c_fill,g_auto,w_480,h_480,q_auto,f_auto/v1/a/b.png",
    );
    assert.equal(
      thumbnailOf(asset("VIDEO", video)),
      "https://res.cloudinary.com/giapha/video/upload/so_0,c_fill,w_480,h_480,q_auto/v1/a/clip.jpg",
    );
  });

  it("tài liệu và đường dẫn ngoài Cloudinary không có ảnh thu nhỏ", () => {
    assert.equal(thumbnailOf(asset("DOCUMENT", "https://res.cloudinary.com/giapha/raw/upload/v1/a.pdf")), null);
    assert.equal(thumbnailOf(asset("IMAGE", "https://example.com/a.jpg")), null);
  });
});

describe("cleanFileName và cleanText", () => {
  it("bỏ đường dẫn Windows và Unix", () => {
    assert.equal(cleanFileName("C:\\Users\\an\\Gia phả họ Lê.pdf"), "Gia phả họ Lê.pdf");
    assert.equal(cleanFileName("../../etc/passwd"), "passwd");
    assert.equal(cleanFileName("thu-muc/con\\tep.txt"), "tep.txt");
  });

  it("bỏ ký tự điều khiển và gộp khoảng trắng", () => {
    assert.equal(cleanFileName("a\u0000b\u001fc\u007f.pdf"), "abc.pdf");
    assert.equal(cleanFileName("a\nb\tc.txt"), "abc.txt");
    assert.equal(cleanFileName("  Sổ   gia   phả .doc  "), "Sổ gia phả .doc");
  });

  it("tên trống sau khi làm sạch thì trả null", () => {
    assert.equal(cleanFileName(""), null);
    assert.equal(cleanFileName("thu-muc/"), null);
    assert.equal(cleanFileName("\u0000\u0001"), null);
    assert.equal(cleanFileName("   "), null);
  });

  it("tên dài bị cắt còn 300 ký tự", () => {
    assert.equal(cleanFileName(`${"a".repeat(400)}.pdf`)!.length, 300);
    assert.equal(cleanFileName(`${"b".repeat(296)}.pdf`), `${"b".repeat(296)}.pdf`);
  });

  it("cleanText gộp khoảng trắng, cắt độ dài, rỗng thì null", () => {
    assert.equal(cleanText("  a \n\n b  ", 10), "a b");
    assert.equal(cleanText("abcdef", 3), "abc");
    assert.equal(cleanText("   ", 5), null);
    assert.equal(cleanText(null, 5), null);
    assert.equal(cleanText(undefined, 5), null);
  });
});

describe("quyền trên tệp lưu trữ", () => {
  type Core = Parameters<typeof assetPermissions>[0];
  const core = (extra: Partial<Core>): Core => ({
    source: "ARCHIVE",
    uploadedById: "u-khac",
    ownerUserId: null,
    personId: null,
    event: null,
    ...extra,
  });
  const viewer = (extra: Partial<AssetViewer> = {}): AssetViewer => ({
    userId: "u1",
    treeId: "t1",
    isOwner: false,
    canEditProfile: () => false,
    ...extra,
  });
  const none = { canEdit: false, canDelete: false, canChangeVisibility: false };

  it("người tải lên được sửa và xóa, không được đổi chế độ hiển thị", () => {
    assert.deepEqual(assetPermissions(core({ uploadedById: "u1" }), viewer()), {
      canEdit: true,
      canDelete: true,
      canChangeVisibility: false,
    });
  });

  it("thành viên khác không có quyền gì", () => {
    assert.deepEqual(assetPermissions(core({}), viewer()), none);
    assert.deepEqual(assetPermissions(core({ source: "EVENT", event: { createdById: "u-khac" } }), viewer()), none);
  });

  it("trưởng họ sửa, xóa được tệp kho chung; tệp hồ sơ chỉ xóa được", () => {
    const owner = viewer({ isOwner: true });
    assert.deepEqual(assetPermissions(core({}), owner), { canEdit: true, canDelete: true, canChangeVisibility: false });
    assert.deepEqual(assetPermissions(core({ source: "PROFILE", personId: "p9" }), owner), {
      canEdit: false,
      canDelete: true,
      canChangeVisibility: false,
    });
  });

  it("isOwner ngoài phạm vi gia phả (treeId null) không có quyền trưởng họ", () => {
    assert.deepEqual(assetPermissions(core({}), viewer({ isOwner: true, treeId: null })), none);
  });

  it("người tạo sự kiện sửa, xóa được tệp của sự kiện đó", () => {
    assert.deepEqual(assetPermissions(core({ source: "EVENT", event: { createdById: "u1" } }), viewer()), {
      canEdit: true,
      canDelete: true,
      canChangeVisibility: false,
    });
    assert.deepEqual(assetPermissions(core({ source: "ARCHIVE", event: { createdById: "u1" } }), viewer()), none);
    assert.deepEqual(
      assetPermissions(core({ source: "EVENT", event: { createdById: "u1" } }), viewer({ treeId: null })),
      none,
    );
  });

  it("chủ hồ sơ: theo tài khoản sở hữu nếu có, không thì theo quyền sửa hồ sơ người đó", () => {
    const editsP1 = viewer({ canEditProfile: (id) => id === "p1" });
    assert.equal(isProfileOwner(core({ source: "PROFILE", ownerUserId: "u1" }), viewer()), true);
    assert.equal(isProfileOwner(core({ source: "PROFILE", ownerUserId: "u2", personId: "p1" }), editsP1), false);
    assert.equal(isProfileOwner(core({ source: "PROFILE", personId: "p1" }), editsP1), true);
    assert.equal(isProfileOwner(core({ source: "PROFILE", personId: "p2" }), editsP1), false);
    assert.equal(isProfileOwner(core({ source: "PROFILE" }), editsP1), false);
    assert.equal(isProfileOwner(core({ source: "ARCHIVE", ownerUserId: "u1" }), viewer()), false);
    assert.deepEqual(assetPermissions(core({ source: "PROFILE", personId: "p1" }), editsP1), {
      canEdit: true,
      canDelete: true,
      canChangeVisibility: true,
    });
  });

  it("meViewer chỉ có quyền của chính tài khoản; publicAssetFilter lọc tệp riêng tư khi xem công khai", () => {
    const me = meViewer("u1");
    assert.equal(me.treeId, null);
    assert.equal(me.isOwner, false);
    assert.equal(me.canEditProfile("p1"), false);
    assert.equal(isProfileOwner(core({ source: "PROFILE", ownerUserId: "u1" }), me), true);
    assert.deepEqual(publicAssetFilter({ publicView: true }), { isPrivate: false });
    assert.deepEqual(publicAssetFilter({ publicView: false }), {});
    assert.deepEqual(publicAssetFilter({}), {});
  });
});
