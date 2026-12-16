import type {
  ChartDirection,
  DraftChanges,
  PersonListItem,
} from "@family-tree/shared-types";
import type { DiagramPreferences } from "@family-tree/shared-types/diagram";
import type { MutableRefObject } from "react";
import type { KinshipTerms } from "../kinship/useKinship";
import type { FamilyModel, GraphData } from "./model";

export type DiagramArea = { minX: number; minY: number; width: number; height: number };

export type SunburstView = { rootId: string | null; levels: number };

export type ChartViewSnapshot = {
  sunburst?: SunburstView;
};

export type ChartExportMode = {
  sunburst?: SunburstView;
  onReady: (element: HTMLElement, area: DiagramArea) => void;
};

export type DiagramHighlight = {
  dimmed: ReadonlySet<string>;
  matched: ReadonlySet<string>;
  lineage: ReadonlySet<string>;
};

export type BranchState = { collapsed: boolean; hiddenCount: number; ownerId: string };

export type GenerationBranchState = { active: boolean };

export type FocusControl = { active: boolean; enabled: boolean; onToggle: () => void };

export const focusControlTitle = (enabled: boolean) =>
  enabled
    ? "Tập trung: chỉ làm nổi tổ tiên, con cháu và vợ/chồng của người đang chọn"
    : "Tập trung: chọn một người trên sơ đồ để dùng";

export type ChartProps = {
  treeId: string;
  model: FamilyModel;
  graph: GraphData;
  branches: ReadonlyMap<string, BranchState>;
  generationBranches: ReadonlyMap<number, GenerationBranchState>;
  preferences: DiagramPreferences;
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
  onSetBranches: (familyKeys: readonly string[], collapsed: boolean) => void;
  onToggleGeneration: (generation: number) => void;
  centerRequest: { personId: string; nonce: number } | null;
  onLocateMe?: (() => void) | undefined;
  focusControl?: FocusControl | undefined;
  terms: KinshipTerms;
  viewRef?: MutableRefObject<ChartViewSnapshot | null>;
  exportMode?: ChartExportMode;
  draft?: DraftChanges | null;
};
