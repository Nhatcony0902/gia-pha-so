import type {
  ChartDirection,
  DraftChanges,
  PersonListItem,
} from "@family-tree/shared-types";
import type { DiagramPreferences } from "@family-tree/shared-types/diagram";
import type { MutableRefObject } from "react";
import type { KinshipTerms } from "../kinship/useKinship";
import type { FamilyModel, GraphData } from "./model";

/** Một vùng theo tọa độ của sơ đồ (đơn vị là px khi phóng 100%). */
export type DiagramArea = { minX: number; minY: number; width: number; height: number };

/** Tâm và số đời đang hiện của vòng hậu duệ. */
export type SunburstView = { rootId: string | null; levels: number };

/** Sơ đồ đang hiện báo ra ngoài trạng thái xem, để ảnh xuất ra giống màn hình. */
export type ChartViewSnapshot = {
  sunburst?: SunburstView;
};

/**
 * Vẽ toàn bộ sơ đồ đang hiện (bỏ các nhánh đang thu gọn) để chụp thành ảnh: ở mức phóng 100%,
 * không nút bấm, không lớp phủ, không kéo thả. Vẽ xong thì gọi `onReady` với phần tử cần chụp
 * (kích thước đúng bằng `area`).
 */
export type ChartExportMode = {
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

/** Nút thu gọn/mở của một nhà (nhóm con chung cha mẹ). ownerId: người giữ nút. */
export type BranchState = { collapsed: boolean; hiddenCount: number; ownerId: string };

/**
 * Nút theo đời ở thanh nhãn đời của sơ đồ cây (bên trái khi dọc, trên cùng khi ngang); bấm là chỉ
 * hiện từ đời 1 tới đời đó.
 * `active`: đời đang hiện (tô màu của đời); không thì đang ẩn (tô xám).
 */
export type GenerationBranchState = { active: boolean };

/**
 * Chế độ tập trung: chỉ làm nổi tổ tiên, con cháu và vợ/chồng của người đang chọn.
 * `enabled`: đang có người được chọn; `active`: đang bật và dùng được.
 */
export type FocusControl = { active: boolean; enabled: boolean; onToggle: () => void };

export const focusControlTitle = (enabled: boolean) =>
  enabled
    ? "Tập trung: chỉ làm nổi tổ tiên, con cháu và vợ/chồng của người đang chọn"
    : "Tập trung: chọn một người trên sơ đồ để dùng";

export type ChartProps = {
  treeId: string;
  /** Mô hình của cả cây (kể cả người đang bị thu gọn). */
  model: FamilyModel;
  /** Đồ thị đã bỏ những người đang bị thu gọn. */
  graph: GraphData;
  /** Nút thu gọn/mở theo nhà (khóa trong `model.families`). */
  branches: ReadonlyMap<string, BranchState>;
  /** Nút thu gọn/mở theo đời (tính từ 0); đời không có nhánh nào thì không có. */
  generationBranches: ReadonlyMap<number, GenerationBranchState>;
  preferences: DiagramPreferences;
  /** Hướng của sơ đồ cây (chỉ sơ đồ cây dùng). Mặc định dọc. */
  treeDirection?: ChartDirection;
  details: ReadonlyMap<string, PersonListItem>;
  showKinship: boolean;
  callOf: (personId: string) => string | null;
  meId: string | null;
  highlight: DiagramHighlight;
  selectedId: string | null;
  relationshipKey: string | null;
  onSelectPerson: (personId: string) => void;
  onSelectRelationship: (relationshipKey: string) => void;
  onToggleBranch: (familyKey: string) => void;
  /** Đặt cùng lúc trạng thái nhiều nhà (sơ đồ tỏa tròn gộp các nhà của một người). */
  onSetBranches: (familyKeys: readonly string[], collapsed: boolean) => void;
  onToggleGeneration: (generation: number) => void;
  /** Yêu cầu đưa một người vào giữa khung nhìn; nonce đổi là bay lại. */
  centerRequest: { personId: string; nonce: number } | null;
  /** Đưa thẻ của người xem vào giữa. Chỉ có khi tài khoản đã gắn với một người trong cây. */
  onLocateMe?: (() => void) | undefined;
  /** Nút "Tập trung" trong cụm nút phóng to/định vị. Không có khi xuất ảnh. */
  focusControl?: FocusControl | undefined;
  terms: KinshipTerms;
  /** Sơ đồ đang hiện ghi trạng thái xem vào đây (dùng khi xuất ảnh). */
  viewRef?: MutableRefObject<ChartViewSnapshot | null>;
  /** Có giá trị là bản vẽ để xuất ảnh, không phải sơ đồ tương tác. */
  exportMode?: ChartExportMode;
  /** Đang xem bản nháp: đánh dấu Mới / Đã sửa / Sẽ xóa (sơ đồ cây). */
  draft?: DraftChanges | null;
};
