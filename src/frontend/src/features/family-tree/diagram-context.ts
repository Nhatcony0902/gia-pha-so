import type { PersonListItem } from "@family-tree/shared-types";
import {
  DEFAULT_DIAGRAM_PREFERENCES,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import { createContext, useContext } from "react";

/** Cài đặt hiển thị dùng chung cho mọi thẻ người, truyền qua context thay vì từng node. */
export type DiagramContextValue = {
  preferences: DiagramPreferences;
  /** Hồ sơ đầy đủ hơn (đã ẩn trường theo quyền), để hiện các trường người dùng chọn. */
  details: ReadonlyMap<string, PersonListItem>;
  /** Hiện nhãn xưng hô ("Góc nhìn của tôi"). */
  showKinship: boolean;
  /** Sơ đồ tương tác (bấm, rê chuột được); bản vẽ để xuất ảnh thì không. */
  interactive: boolean;
  /** Sơ đồ cây ngang: điểm nối cha mẹ/con ở cạnh trái/phải thẻ, vợ chồng ở cạnh trên/dưới. */
  horizontal: boolean;
  onToggleBranch: (familyKey: string) => void;
};

export const DiagramContext = createContext<DiagramContextValue>({
  preferences: DEFAULT_DIAGRAM_PREFERENCES,
  details: new Map(),
  showKinship: false,
  interactive: true,
  horizontal: false,
  onToggleBranch: () => {},
});

export const useDiagramContext = () => useContext(DiagramContext);
