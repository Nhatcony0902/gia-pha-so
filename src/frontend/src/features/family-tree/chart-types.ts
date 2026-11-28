import type { PersonListItem } from "@family-tree/shared-types";
import type { DiagramPreferences } from "@family-tree/shared-types/diagram";
import type { MutableRefObject } from "react";
import type { KinshipTerms } from "../kinship/useKinship";
import type { FamilyModel, GraphData } from "./model";

/** Một vùng theo tọa độ của sơ đồ (đơn vị là px khi phóng 100%). */
export type DiagramArea = { minX: number; minY: number; width: number; height: number };

/** Tâm và số đời đang hiện của vòng hậu duệ. */
export type SunburstView = { rootId: string | null; levels: number };

/** Sơ đồ đang hiện báo ra ngoài phần đang xem, để xuất ảnh giống màn hình. */
export type ChartViewSnapshot = {
  /** Phần sơ đồ đang nằm trong khung nhìn, null nếu chưa vẽ xong. */
  visibleArea: () => DiagramArea | null;
  sunburst?: SunburstView;
};

/**
 * Vẽ sơ đồ để chụp thành ảnh: ở mức phóng 100%, không nút bấm, không lớp phủ, không kéo thả.
 * Vẽ xong thì gọi `onReady` với phần tử cần chụp (kích thước đúng bằng `area`).
 */
export type ChartExportMode = {
  /** Vùng cần chụp; null là toàn bộ sơ đồ. */
  area: DiagramArea | null;
  sunburst?: SunburstView;
  onReady: (element: HTMLElement, area: DiagramArea) => void;
};

/** Những người cần làm nổi hoặc làm mờ, tính một lần cho mọi kiểu sơ đồ. */
export type DiagramHighlight = {
  /** Không khớp tìm kiếm, bộ lọc hoặc chế độ tập trung. */
  dimmed: ReadonlySet<string>;
  /** Khớp ô tìm kiếm. */
  matched: ReadonlySet<string>;
  /** Huyết thống trực hệ của "tôi" (chỉ có khi bật Góc nhìn của tôi). */
  lineage: ReadonlySet<string>;
};

export type BranchState = { collapsed: boolean; hiddenCount: number };

export type ChartProps = {
  treeId: string;
  /** Mô hình của cả cây (kể cả người đang bị thu gọn). */
  model: FamilyModel;
  /** Đồ thị đã bỏ những người đang bị thu gọn. */
  graph: GraphData;
  /** Nút thu gọn/mở theo người giữ nút. */
  branches: ReadonlyMap<string, BranchState>;
  preferences: DiagramPreferences;
  details: ReadonlyMap<string, PersonListItem>;
  showKinship: boolean;
  callOf: (personId: string) => string | null;
  meId: string | null;
  highlight: DiagramHighlight;
  selectedId: string | null;
  relationshipKey: string | null;
  onSelectPerson: (personId: string) => void;
  onSelectRelationship: (relationshipKey: string) => void;
  onToggleBranch: (personId: string) => void;
  /** Yêu cầu đưa một người vào giữa khung nhìn; nonce đổi là bay lại. */
  centerRequest: { personId: string; nonce: number } | null;
  terms: KinshipTerms;
  /** Sơ đồ đang hiện ghi phần đang xem vào đây (dùng khi xuất ảnh vùng đang xem). */
  viewRef?: MutableRefObject<ChartViewSnapshot | null>;
  /** Có giá trị là bản vẽ để xuất ảnh, không phải sơ đồ tương tác. */
  exportMode?: ChartExportMode;
};
