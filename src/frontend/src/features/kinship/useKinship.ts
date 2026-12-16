import type {
  FamilyTreeGraph,
  Gender,
  KinshipSettingsResponse,
  MarriageStatus,
  ParentKind,
} from "@family-tree/shared-types";
import {
  buildKinshipGraph,
  capitalize,
  createKinshipResolver,
  directRelativeLabel,
  directRoleTerm,
  kinshipLabel,
  kinshipTerm,
  relationshipTypeLabel,
  type DirectRole,
  type KinshipGender,
  type KinshipKey,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
import { KINSHIP_SETTINGS_KEY, getKinshipSettings } from "./api";

export type KinshipTerms = {
  overrides: KinshipOverrides;
  term: (key: KinshipKey) => string;
  label: (keys: readonly KinshipKey[]) => string;
  role: (role: DirectRole, gender: KinshipGender) => string;
  Role: (role: DirectRole, gender: KinshipGender) => string;
  typeLabel: (type: "PARENT_CHILD" | "SPOUSE") => string;
  parentWord: string;
  spouseWord: string;
};

export function makeKinshipTerms(overrides: KinshipOverrides): KinshipTerms {
  const role = (value: DirectRole, gender: KinshipGender) => directRoleTerm(overrides, value, gender);
  return {
    overrides,
    term: (key) => kinshipTerm(overrides, key),
    label: (keys) => kinshipLabel(overrides, keys),
    role,
    Role: (value, gender) => capitalize(role(value, gender)),
    typeLabel: (type) => relationshipTypeLabel(overrides, type),
    parentWord: role("PARENT", "UNKNOWN"),
    spouseWord: role("SPOUSE", "UNKNOWN"),
  };
}

const settingsKey = (userId: string | undefined) => [...KINSHIP_SETTINGS_KEY, userId ?? null];

export function useKinshipSettings() {
  const { user } = useAuth();
  return useQuery({
    queryKey: settingsKey(user?.id),
    queryFn: getKinshipSettings,
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });
}

export function useStoreKinshipSettings() {
  const client = useQueryClient();
  const { user } = useAuth();
  return useCallback(
    (settings: KinshipSettingsResponse) =>
      client.setQueryData(settingsKey(user?.id), settings),
    [client, user?.id],
  );
}

const EMPTY: KinshipOverrides = {};

export function useKinshipTerms(): KinshipTerms {
  const { user } = useAuth();
  const settings = useKinshipSettings();
  const overrides = (user && settings.data?.overrides) || EMPTY;
  return useMemo(() => makeKinshipTerms(overrides), [overrides]);
}

export function useMyKinship(graph: FamilyTreeGraph | undefined) {
  const terms = useKinshipTerms();
  const meId = graph?.tree.myPersonId ?? null;
  const resolver = useMemo(() => {
    if (!graph || !meId || !graph.nodes.some((node) => node.id === meId)) return null;
    return createKinshipResolver(buildKinshipGraph(graph.nodes, graph.edges), meId);
  }, [graph, meId]);
  const callOf = useCallback(
    (personId: string) => {
      const result = resolver?.(personId);
      return result ? terms.label(result.keys) : null;
    },
    [resolver, terms],
  );
  const selfCall = terms.term("SELF");
  return { meId, linked: Boolean(resolver), callOf, selfCall };
}

export function relativeRoleLabel(
  terms: KinshipTerms,
  relative: {
    role: DirectRole;
    person: { gender: Gender };
    parentKind?: ParentKind | null;
    marriageStatus?: MarriageStatus | null;
  },
) {
  return directRelativeLabel(
    (role, gender) => terms.Role(role, gender),
    relative.role,
    relative.person.gender,
    relative.parentKind,
    relative.marriageStatus,
  );
}
