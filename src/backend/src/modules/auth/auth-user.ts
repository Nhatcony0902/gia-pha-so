import type { AuthUser } from "@family-tree/shared-types";
import { normalizeUserSettings } from "@family-tree/shared-types/settings";
import type { Prisma, SystemRole } from "@prisma/client";

export type AuthUserSource = {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  passwordHash: string | null;
  systemRole: SystemRole;
  settings: Prisma.JsonValue | null;
};

export function toAuthUser(user: AuthUserSource): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    hasPassword: Boolean(user.passwordHash),
    isAdmin: user.systemRole === "ADMIN",
    settings: normalizeUserSettings(user.settings),
  };
}
