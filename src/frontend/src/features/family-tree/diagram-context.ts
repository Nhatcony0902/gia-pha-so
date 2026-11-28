import type { PersonListItem } from "@family-tree/shared-types";
import {
  DEFAULT_DIAGRAM_PREFERENCES,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import { createContext, useContext } from "react";
import { cardMetrics, type CardMetrics } from "./card-layout";

/** Cài đặt hiển thị dùng chung cho mọi thẻ người, truyền qua context thay vì từng node. */
export type DiagramContextValue = {
  preferences: DiagramPreferences;
  metrics: CardMetrics;
  /** Hồ sơ đầy đủ hơn (đã ẩn trường theo quyền), để hiện các trường người dùng chọn. */
  details: ReadonlyMap<string, PersonListItem>;
  /** Hiện nhãn xưng hô ("Góc nhìn của tôi"). */
  showKinship: boolean;
  onToggleBranch: (personId: string) => void;
};

export const DiagramContext = createContext<DiagramContextValue>({
  preferences: DEFAULT_DIAGRAM_PREFERENCES,
  metrics: cardMetrics(DEFAULT_DIAGRAM_PREFERENCES),
  details: new Map(),
  showKinship: false,
  onToggleBranch: () => {},
});

export const useDiagramContext = () => useContext(DiagramContext);
