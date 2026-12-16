import type { Gender } from "@family-tree/shared-types";
import { Camera, Mail, Unlink } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { surfaceCardClass } from "../../lib/ui-classes";

export const profileColumnsClass =
  "grid items-stretch gap-5 lg:grid-cols-[minmax(300px,0.95fr)_minmax(0,1.65fr)]";

export function ProfileHeaderCard({
  name,
  avatarUrl,
  gender,
  deceased,
  subtitle,
  onPickAvatar,
  uploading = false,
  email,
  accountLinked,
  children,
}: {
  name: string;
  avatarUrl: string | null;
  gender: Gender | undefined;
  deceased: boolean;
  subtitle?: ReactNode;
  email?: string | null;
  accountLinked?: boolean;
  onPickAvatar?: (file: File) => void;
  uploading?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className={`${surfaceCardClass} flex flex-col items-center gap-4 p-6 text-center`}>
      <Avatar
        name={name}
        src={avatarUrl}
        gender={gender}
        deceased={deceased}
        size="3xl"
        className="font-display"
      >
        {onPickAvatar && (
          <label
            className="absolute inset-x-0 bottom-0 flex cursor-pointer justify-center bg-black/55 py-2 text-white"
            title="Đổi ảnh đại diện"
          >
            <Camera size={17} />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) onPickAvatar(file);
              }}
            />
          </label>
        )}
      </Avatar>
      <div className="grid justify-items-center gap-1">
        <h2 className="m-0 font-display text-2xl">{name}</h2>
        {subtitle && <p className="m-0 text-sm text-ink-subtle">{subtitle}</p>}
        {email !== undefined && (
          <p className="m-0 mt-1 flex max-w-full items-center gap-1.5 text-sm text-ink-soft">
            <Mail size={14} className="shrink-0 text-ink-subtle" aria-hidden="true" />
            {email ? (
              <a href={`mailto:${email}`} className="truncate text-ink-soft no-underline hover:underline">
                {email}
              </a>
            ) : (
              <span className="text-ink-subtle">Chưa có email</span>
            )}
          </p>
        )}
        {accountLinked === false && (
          <Badge
            tone="neutral"
            icon={Unlink}
            className="mt-1"
            title="Hồ sơ này chưa gắn với tài khoản nào"
          >
            Chưa liên kết tài khoản
          </Badge>
        )}
        {children}
      </div>
    </section>
  );
}
