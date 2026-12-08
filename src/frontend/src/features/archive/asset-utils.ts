import type {
  ArchiveAsset,
  AssetKind,
  AssetKindGroup,
  AssetSource,
} from "@family-tree/shared-types";
import {
  CalendarDays,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Presentation,
  Archive,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export const kindLabel: Record<AssetKind, string> = {
  IMAGE: "Ảnh",
  VIDEO: "Video",
  DOCUMENT: "Tài liệu",
  LINK: "Liên kết",
};

export const kindIcon: Record<AssetKind, LucideIcon> = {
  IMAGE: ImageIcon,
  VIDEO: Film,
  DOCUMENT: FileText,
  LINK: Link2,
};

/** Ba nhóm loại tư liệu trên trang Kho lưu trữ. */
export const kindGroupLabel: Record<AssetKindGroup, string> = {
  MEDIA: "Ảnh/video",
  DOCUMENT: "Tài liệu",
  LINK: "Liên kết",
};

export const kindGroupIcon: Record<AssetKindGroup, LucideIcon> = {
  MEDIA: ImageIcon,
  DOCUMENT: FileText,
  LINK: Link2,
};

export const sourceLabel: Record<AssetSource, string> = {
  ARCHIVE: "Kho lưu trữ",
  EVENT: "Sự kiện",
  PROFILE: "Hồ sơ",
};

export const sourceIcon: Record<AssetSource, LucideIcon> = {
  ARCHIVE: Archive,
  EVENT: CalendarDays,
  PROFILE: UserRound,
};

/** Biểu tượng theo định dạng tài liệu. */
export function documentIcon(format: string | null): LucideIcon {
  if (!format) return FileText;
  if (["xls", "xlsx", "ods", "csv"].includes(format)) return FileSpreadsheet;
  if (["ppt", "pptx", "odp"].includes(format)) return Presentation;
  if (format === "zip") return FileArchive;
  return FileText;
}

export function fileSize(bytes: number | null) {
  if (!bytes) return "";
  if (bytes >= 1024 * 1024)
    return `${(bytes / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const dayFormat = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const monthFormat = new Intl.DateTimeFormat("vi-VN", {
  month: "long",
  year: "numeric",
});
const shortDate = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export const formatShortDate = (value: string) => shortDate.format(new Date(value));

/** Khóa ngày theo giờ địa phương (YYYY-MM-DD). */
export function localDayKey(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export type GroupBy = "day" | "month" | "year";

/** Gom tư liệu theo ngày, tháng hoặc năm (danh sách đã sắp xếp sẵn). */
export function groupAssets(assets: ArchiveAsset[], by: GroupBy) {
  const groups: Array<{ key: string; label: string; assets: ArchiveAsset[] }> = [];
  for (const asset of assets) {
    const date = new Date(asset.date);
    const key =
      by === "year"
        ? String(date.getFullYear())
        : by === "month"
          ? localDayKey(date).slice(0, 7)
          : localDayKey(date);
    let group = groups.at(-1);
    if (!group || group.key !== key) {
      const label =
        by === "year"
          ? `Năm ${date.getFullYear()}`
          : by === "month"
            ? monthFormat.format(date)
            : dayLabel(date);
      group = { key, label: label[0]!.toUpperCase() + label.slice(1), assets: [] };
      groups.push(group);
    }
    group.assets.push(asset);
  }
  return groups;
}

function dayLabel(date: Date) {
  const today = localDayKey(new Date());
  const yesterday = localDayKey(new Date(Date.now() - 86_400_000));
  const key = localDayKey(date);
  if (key === today) return "Hôm nay";
  if (key === yesterday) return "Hôm qua";
  return dayFormat.format(date);
}

/** Mốc ISO đầu ngày (giờ địa phương) của một ngày YYYY-MM-DD. */
export const startOfDayIso = (day: string) =>
  new Date(`${day}T00:00:00`).toISOString();

/** Mốc ISO đầu ngày hôm sau, dùng làm cận trên (không tính) khi lọc. */
export const endOfDayIso = (day: string) => {
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString();
};

/** Ngày YYYY-MM-DD → ISO giữa trưa giờ địa phương, để đổi múi giờ không lệch ngày. */
export const dayToIso = (day: string) =>
  day ? new Date(`${day}T12:00:00`).toISOString() : null;

/** Tên hiển thị của tư liệu. */
export function assetTitle(asset: ArchiveAsset) {
  if (asset.title) return asset.title;
  if (asset.kind === "LINK") return asset.link?.host ?? "Liên kết";
  return kindLabel[asset.kind];
}

/** Tư liệu có xem được ngay trong trang (không phải tải về). */
export const canPreview = (asset: ArchiveAsset) =>
  asset.kind === "IMAGE" ||
  asset.kind === "VIDEO" ||
  (asset.kind === "DOCUMENT" &&
    (asset.mimeType === "application/pdf" ||
      asset.mimeType === "text/plain" ||
      asset.mimeType === "text/csv" ||
      asset.format === "pdf"));
