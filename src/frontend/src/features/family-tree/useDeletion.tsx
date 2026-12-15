import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { DeletionImpact, DeletionMode } from "@family-tree/shared-types";
import { useNotifications } from "../../app/providers/NotificationProvider";
import {
  compactDangerButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";
import { personLabel } from "../../lib/person-label";
import {
  draftDeletePerson,
  draftDeleteRelationship,
  getDraftPersonDeletionImpact,
  getDraftRelationshipDeletionImpact,
} from "../drafts/api";
import { EDIT_LOCK_MESSAGE, refreshDraft, useEditLock, useTreeView } from "../drafts/view";
import { DialogShell } from "./ManagementDialogs";

type Target =
  | { kind: "person"; id: string; label: string }
  | { kind: "relationship"; id: string; label: string };

/**
 * Xóa người hoặc quan hệ (vào bản nháp; xuất bản hoặc được duyệt mới xóa khỏi cây). Nếu có người
 * không còn nối với cây, hỏi giữ họ lại (thành một nhánh riêng trong gia phả) hay xóa cùng
 * (không được khi có người đã liên kết tài khoản). Ảnh hưởng tính trên cây đã chồng bản nháp.
 */
export function useDeletion(treeId: string, onDeleted?: (target: Target) => void) {
  const client = useQueryClient();
  const notice = useNotifications();
  const view = useTreeView();
  const editLock = useEditLock(treeId);
  const [pending, setPending] = useState<{
    target: Target;
    impact: DeletionImpact;
  } | null>(null);
  const remove = useMutation({
    mutationFn: ({ target, mode }: { target: Target; mode?: DeletionMode }) =>
      target.kind === "person"
        ? draftDeletePerson(treeId, target.id, mode)
        : draftDeleteRelationship(treeId, target.id, mode),
    onSuccess: (_, { target }) => {
      setPending(null);
      void refreshDraft(client, treeId);
      view.setDraft(true);
      notice.toast(
        target.kind === "person"
          ? "Đã thêm việc xóa thành viên vào bản nháp"
          : "Đã thêm việc xóa quan hệ vào bản nháp",
        "success",
      );
      onDeleted?.(target);
    },
    onError: (error) =>
      notice.alert(
        "Không thể xóa",
        error instanceof Error ? error.message : "Vui lòng thử lại",
      ),
  });

  const request = async (target: Target) => {
    // Đã có bản nháp mà đang xem Bản gốc: chỉ xóa được từ Bản nháp.
    if (editLock.locked) {
      notice.alert("Không thể xóa", EDIT_LOCK_MESSAGE);
      return;
    }
    let impact: DeletionImpact;
    try {
      impact =
        target.kind === "person"
          ? await getDraftPersonDeletionImpact(treeId, target.id)
          : await getDraftRelationshipDeletionImpact(treeId, target.id);
    } catch (error) {
      notice.alert(
        "Không thể xóa",
        error instanceof Error ? error.message : "Vui lòng thử lại",
      );
      return;
    }
    if (impact.disconnected.length) {
      setPending({ target, impact });
      return;
    }
    const accepted = await notice.confirm(
      target.kind === "person" ? "Xóa thành viên" : "Xóa quan hệ",
      target.kind === "person"
        ? `Xóa ${target.label} và các quan hệ liên quan? Việc xóa vào bản nháp trước, xuất bản (hoặc được trưởng họ duyệt) mới xóa khỏi gia phả.`
        : "Xóa quan hệ này? Việc xóa vào bản nháp trước, xuất bản (hoặc được trưởng họ duyệt) mới xóa khỏi gia phả.",
    );
    if (accepted) remove.mutate({ target });
  };

  const impact = pending?.impact;
  const dialog = pending && impact && (
    <DialogShell
      title={pending.target.kind === "person" ? "Xóa thành viên" : "Xóa quan hệ"}
      onClose={() => !remove.isPending && setPending(null)}
    >
      <p className="mt-0 text-sm">
        Xóa {pending.target.label} sẽ làm {impact.disconnected.length} người
        không còn nối với phần còn lại của cây:
      </p>
      <ul className="mt-0 max-h-48 overflow-y-auto pl-5 text-sm">
        {impact.disconnected.map((person) => (
          <li key={person.id}>{personLabel(person)}</li>
        ))}
      </ul>
      <div className="grid gap-3">
        <div className="rounded-xl border border-border-default bg-white p-3 text-sm">
          <strong>Giữ lại.</strong> Những người này vẫn ở trong gia phả, thành
          một nhánh riêng. Sau này có thể nối lại bằng cách thêm quan hệ.
          {impact.lostAccess.length > 0 && (
            <>
              {" "}
              Bạn sẽ không còn quản lý được{" "}
              {impact.lostAccess.map(personLabel).join(", ")} vì họ không còn
              thuộc nhánh của bạn.
            </>
          )}
        </div>
        <div className="rounded-xl border border-[#d9a49d] bg-[#fff8f6] p-3 text-sm">
          <strong>Xóa cùng.</strong> Xóa luôn những người trên khỏi gia phả.
          {impact.mappedDisconnected.length > 0 && (
            <>
              {" "}
              Không làm được vì{" "}
              {impact.mappedDisconnected.map(personLabel).join(", ")} đã liên
              kết tài khoản.
            </>
          )}
        </div>
      </div>
      <footer className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={remove.isPending}
          onClick={() => setPending(null)}
        >
          Hủy
        </button>
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={remove.isPending}
          onClick={() => remove.mutate({ target: pending.target, mode: "keep" })}
        >
          Xóa và giữ lại họ
        </button>
        <button
          type="button"
          className={compactDangerButtonClass}
          disabled={remove.isPending || impact.mappedDisconnected.length > 0}
          onClick={() => remove.mutate({ target: pending.target, mode: "cascade" })}
        >
          Xóa cùng
        </button>
      </footer>
    </DialogShell>
  );

  return { request, dialog, deleting: remove.isPending, deletingTarget: remove.variables?.target };
}
