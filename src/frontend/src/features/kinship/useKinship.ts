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

/** Bộ từ đang dùng, gói thành các hàm tra cho giao diện. */
export type KinshipTerms = {
  overrides: KinshipOverrides;
  term: (key: KinshipKey) => string;
  label: (keys: readonly KinshipKey[]) => string;
  /** Từ vai trò trực tiếp, viết thường: "bố", "con gái", "bố/mẹ". */
  role: (role: DirectRole, gender: KinshipGender) => string;
  /** Như role nhưng viết hoa chữ đầu, dùng làm nhãn. */
  Role: (role: DirectRole, gender: KinshipGender) => string;
  /** "Bố/mẹ – con", "Vợ chồng". */
  typeLabel: (type: "PARENT_CHILD" | "SPOUSE") => string;
  /** "bố/mẹ" */
  parentWord: string;
  /** "vợ/chồng" */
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

/** Ghi kết quả của một thao tác (mọi API xưng hô đều trả lại toàn bộ cài đặt) vào cache. */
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

/** Bộ từ của tài khoản đang đăng nhập. Khách hoặc lúc đang tải thì dùng bộ mặc định (Bố / mẹ). */
export function useKinshipTerms(): KinshipTerms {
  const { user } = useAuth();
  const settings = useKinshipSettings();
  const overrides = (user && settings.data?.overrides) || EMPTY;
  return useMemo(() => makeKinshipTerms(overrides), [overrides]);
}

/**
 * Xưng hô của "tôi" (hồ sơ gắn với tài khoản trong gia phả này) với từng người trong cây.
 * Chưa gắn hồ sơ thì không tính (linked = false, callOf luôn trả null).
 */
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
  /** Từ gọi chính người xem (khóa SELF), viết thường: mặc định "tôi". */
  const selfCall = terms.term("SELF");
  return { meId, linked: Boolean(resolver), callOf, selfCall };
}

/**
 * Nhãn người thân trong một gia phả: "Ba nuôi", "Vợ", "Chồng cũ", "Bạn đời · ly thân", "Con gái".
 * Giới tính "Khác" dùng từ trung tính. Chưa kết hôn thì gọi là bạn đời với mọi giới tính.
 */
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
