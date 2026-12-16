import type { PersonListItem } from "@family-tree/shared-types";
import {
  DEFAULT_DIAGRAM_PREFERENCES,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import { createContext, useContext } from "react";

export type DiagramContextValue = {
  preferences: DiagramPreferences;
  details: ReadonlyMap<string, PersonListItem>;
  showKinship: boolean;
  interactive: boolean;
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
