import type { LinkedPerson, PersonNode, TreeRole } from "@family-tree/shared-types";
import { Crown, Eye, UserCheck, type LucideIcon } from "lucide-react";
import { Avatar } from "../../components/ui/Avatar";
import { Badge, CodeBadge, type BadgeTone } from "../../components/ui/Badge";
import { roleLabel } from "./api";

export const roleMeta: Record<
  TreeRole,
  { tone: BadgeTone; icon: LucideIcon; description: string }
> = {
  OWNER: { tone: "accent", icon: Crown, description: "Người tạo gia phả, có mọi quyền" },
  MEMBER: { tone: "success", icon: UserCheck, description: "Đã liên kết với một hồ sơ trong cây" },
  GUEST: { tone: "neutral", icon: Eye, description: "Được mời, chưa liên kết hồ sơ" },
};

export function RoleBadge({ role }: { role: TreeRole }) {
  const meta = roleMeta[role];
  return (
    <Badge tone={meta.tone} icon={meta.icon} title={meta.description}>
      {roleLabel[role]}
    </Badge>
  );
}

/** Một người trong cây: ảnh, tên và mã số. Lấy ảnh/giới tính từ cây nếu có. */
export function PersonChip({
  person,
  node,
  size = "xs",
  className = "",
}: {
  person: LinkedPerson;
  node?: PersonNode;
  size?: "xs" | "sm";
  className?: string;
}) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border border-border-default bg-white py-0.5 pr-2 pl-0.5 text-xs font-semibold text-ink ${className}`}
    >
      <Avatar
        name={person.fullName}
        src={node?.avatarUrl}
        {...(node ? { gender: node.gender } : {})}
        size={size}
      />
      <CodeBadge code={person.code} />
      <span className="truncate">{person.fullName}</span>
    </span>
  );
}
