import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { surfaceCardClass } from "../../lib/ui-classes";
import { AssetViewer } from "../archive/AssetViewer";
import { facesKey, getPersonFaces, unassignFace } from "./api";
import { confirmUnassign } from "./FacesPanel";

/** "Ảnh có người này" trên trang hồ sơ: ảnh có mặt người đó. Không có ảnh thì không hiện gì. */
export function PersonFacePhotos({ treeId, personId, name }: { treeId: string; personId: string; name: string }) {
  const client = useQueryClient();
  const notice = useNotifications();
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const photos = useQuery({
    queryKey: [...facesKey(treeId), "person", personId],
    queryFn: () => getPersonFaces(treeId, personId),
    enabled: Boolean(treeId && personId),
  });
  const list = photos.data?.photos ?? [];
  if (!list.length) return null;
  const assets = list.map((photo) => photo.asset);
  const refresh = () => client.invalidateQueries({ queryKey: facesKey(treeId) });

  const remove = async (faceId: string) => {
    if (!(await confirmUnassign(notice, name))) return;
    setBusy(faceId);
    try {
      await unassignFace(treeId, faceId);
      await refresh();
    } catch (error) {
      notice.alert("Không thực hiện được", error instanceof Error ? error.message : "Vui lòng thử lại");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section id="anh-co-nguoi-nay" className={`${surfaceCardClass} p-5`} aria-label={`Ảnh có ${name}`}>
      <h2 className="m-0 mb-3 font-display text-lg font-semibold">Ảnh có người này</h2>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-2 p-0">
        {list.map((photo, index) => (
          <li key={photo.faceId} className="group relative">
            <button
              type="button"
              onClick={() => setOpen(index)}
              className="block aspect-square w-full cursor-pointer overflow-hidden rounded-lg border-0 bg-neutral-200 p-0"
              aria-label={photo.asset.title ?? "Mở ảnh"}
            >
              <img
                src={photo.asset.thumbnailUrl ?? photo.asset.url ?? ""}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            </button>
            {photos.data?.canManage && (
              <button
                type="button"
                disabled={busy === photo.faceId}
                onClick={() => void remove(photo.faceId)}
                className="absolute top-1 right-1 grid size-7 cursor-pointer place-items-center rounded-full border-0 bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 disabled:opacity-50"
                aria-label={`Bỏ ảnh khỏi ${name}`}
                title="Bỏ ảnh"
              >
                <X size={14} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {open !== null && (
        <AssetViewer
          assets={assets}
          index={open}
          onIndexChange={setOpen}
          onClose={() => setOpen(null)}
          place={{ treeId }}
          treeId={treeId}
          readOnly={() => true}
          focus={(asset) => list.find((photo) => photo.asset.id === asset.id)?.box}
          onChanged={() => void refresh()}
          onDeleted={() => void refresh()}
        />
      )}
    </section>
  );
}
