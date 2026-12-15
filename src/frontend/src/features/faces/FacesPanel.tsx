import type { ArchiveAsset, FaceBox, FaceGroup, FacePersonGroup, FaceReviewItem } from "@family-tree/shared-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ScanFace, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { PageHeading } from "../../components/PageHeader";
import { CodeBadge } from "../../components/ui/Badge";
import { LoadingLine } from "../../components/ui/LoadingLine";
import { PersonPicker, type PickablePerson } from "../../components/ui/PersonPicker";
import { personLabel } from "../../lib/person-label";
import { surfaceCardClass } from "../../lib/ui-classes";
import { AssetViewer } from "../archive/AssetViewer";
import { getTreeGraph } from "../family-tree/api";
import { assignFaces, facesKey, getFaceReview, getPersonFaces, ignoreFace, rejectFaces, unassignFace } from "./api";
import { FaceThumb } from "./FaceThumb";

export type FacesTab = "pending" | "people";

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Vui lòng thử lại");
const iconButton =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-45";
const confirmClass = `${iconButton} border-[#9fd3b0] bg-[#eaf6ee] text-[#2f7a4a] hover:not-disabled:bg-[#d6efdf]`;
const rejectClass = `${iconButton} border-[#e5b5ad] bg-[#fff4f2] text-[#a33d32] hover:not-disabled:bg-[#fde3df]`;
const backClass =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-soft hover:bg-surface-hover hover:text-ink";
const PREVIEW = 8;
/** Hỏi trước khi bỏ một ảnh khỏi người đã xác nhận (dùng chung với trang hồ sơ). */
export const confirmUnassign = (notice: ReturnType<typeof useNotifications>, name: string) =>
  notice.confirm("Bỏ ảnh?", name ? `Ảnh này sẽ không còn được gắn với ${name}.` : "Ảnh này sẽ không còn được gắn với người này.", {
    confirm: "Bỏ ảnh",
  });

/** Bỏ dấu, chữ thường: tìm "nguyen van" ra "Nguyễn Văn". */
const normalize = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLocaleLowerCase("vi");

/** Khóa query danh sách khuôn mặt (dùng chung với cột trái của Kho lưu trữ để đếm). */
export const faceReviewKey = (treeId: string) => [...facesKey(treeId), "review"] as const;

/** `enabled`: tắt cho người ngoài xem gia phả công khai (mục Khuôn mặt chỉ dành cho thành viên). */
export function useFaceReview(treeId: string, enabled = true) {
  return useQuery({
    queryKey: faceReviewKey(treeId),
    queryFn: () => getFaceReview(treeId),
    enabled: Boolean(treeId) && enabled,
  });
}

/** Mở trình xem ảnh cho danh sách ảnh (theo id ảnh), bắt đầu từ ảnh `start`. */
function useViewer(treeId: string) {
  const [state, setState] = useState<{
    assets: ArchiveAsset[];
    index: number;
    /** Khuôn mặt cần chỉ ra trong từng ảnh, theo id ảnh. */
    boxes: Map<string, FaceBox>;
  } | null>(null);
  const viewer = state && (
    <AssetViewer
      assets={state.assets}
      index={state.index}
      focus={(asset) => state.boxes.get(asset.id)}
      onIndexChange={(index) => setState((current) => (current ? { ...current, index } : null))}
      onClose={() => setState(null)}
      place={{ treeId }}
      treeId={treeId}
      readOnly={() => true}
      onChanged={() => {}}
      onDeleted={() => setState(null)}
    />
  );
  return {
    open: (assets: ArchiveAsset[], index: number, boxes: Map<string, FaceBox>) =>
      assets.length && setState({ assets, index, boxes }),
    viewer,
  };
}

/**
 * Khuôn mặt trong Kho lưu trữ: "Chưa xác định" (các nhóm mặt, có hoặc chưa có tên gợi ý) và
 * "Đã xác nhận" (theo người; bấm một người để xem ảnh của người đó). Mọi người xem được, chỉ
 * trưởng họ xác nhận và hủy.
 */
export function FacesPanel({
  treeId,
  tab,
  personId,
  onOpenPerson,
  query = "",
}: {
  treeId: string;
  tab: FacesTab;
  personId: string | null;
  onOpenPerson: (personId: string | null) => void;
  /** Tìm người trong Đã xác nhận. */
  query?: string;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const review = useFaceReview(treeId);
  const canManage = Boolean(review.data?.canManage);
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    enabled: Boolean(treeId && canManage),
  });
  const persons: PickablePerson[] = graph.data?.nodes ?? [];
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const { open, viewer } = useViewer(treeId);

  /** Một thao tác trên các mặt: khóa nút tới khi xong, lỗi thì báo. */
  const run = async (ids: string[], action: () => Promise<unknown>) => {
    setBusy((current) => new Set([...current, ...ids]));
    try {
      await action();
      await client.invalidateQueries({ queryKey: facesKey(treeId) });
    } catch (error) {
      notice.alert("Không thực hiện được", errorText(error));
    } finally {
      setBusy((current) => new Set([...current].filter((id) => !ids.includes(id))));
    }
  };

  const data = review.data;
  // Ô tìm ở cột trái (Đã xác nhận): theo tên không dấu hoặc mã số ("12", "#12").
  const keyword = normalize(query.trim().replace(/^#/, ""));
  const people = (data?.people ?? []).filter(
    (group) =>
      !keyword ||
      normalize(group.person.fullName).includes(keyword) ||
      String(group.person.code ?? "") === keyword,
  );
  const assetsById = new Map((data?.assets ?? []).map((asset) => [asset.id, asset]));
  const openFaces = (faces: FaceReviewItem[], face: FaceReviewItem) => {
    const ids = [...new Set(faces.map((item) => item.image.id))];
    const list = ids.flatMap((id) => assetsById.get(id) ?? []);
    // Mỗi ảnh một mặt của nhóm (mặt vừa bấm với ảnh của nó).
    const boxes = new Map(faces.map((item) => [item.image.id, item.box]));
    boxes.set(face.image.id, face.box);
    open(list, Math.max(0, list.findIndex((asset) => asset.id === face.image.id)), boxes);
  };

  // Người không còn ảnh nào được xác nhận (vừa bỏ ảnh cuối): quay về danh sách.
  const gone = Boolean(tab === "people" && personId && data && !data.people.some((item) => item.person.id === personId));
  useEffect(() => {
    if (gone) onOpenPerson(null);
  }, [gone]);

  if (tab === "people" && personId) {
    const group = data?.people.find((item) => item.person.id === personId);
    return (
      <>
        <PersonPhotos
          treeId={treeId}
          personId={personId}
          name={group?.person.fullName ?? ""}
          code={group?.person.code}
          cover={group?.cover}
          onBack={() => onOpenPerson(null)}
          onOpen={open}
          onUnassign={async (faceId) => {
            if (await confirmUnassign(notice, group?.person.fullName ?? ""))
              void run([faceId], () => unassignFace(treeId, faceId));
          }}
          busy={busy}
        />
        {viewer}
      </>
    );
  }

  return (
    <>
      <PageHeading title={tab === "pending" ? "Chưa xác định" : "Đã xác nhận"} />
      {review.isLoading && <LoadingLine text="Đang tải…" />}
      {review.isError && <p className="m-0 text-sm text-[#8d3d32]">{errorText(review.error)}</p>}
      {data && tab === "pending" &&
        (data.groups.length ? (
          <ul className="m-0 mt-5 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] gap-3 p-0">
            {data.groups.map((group) => {
              const ids = group.faces.map((face) => face.id);
              return (
                <GroupCard
                  key={`${group.id}:${group.suggested?.id ?? ""}`}
                  group={group}
                  persons={persons}
                  canManage={canManage}
                  busy={ids.some((id) => busy.has(id))}
                  onOpen={(face) => openFaces(group.faces, face)}
                  onConfirm={(person) => void run(ids, () => assignFaces(treeId, ids, person))}
                  onReject={() =>
                    void run(ids, () => (group.suggested ? rejectFaces(treeId, ids) : ignoreFace(treeId, ids)))
                  }
                />
              );
            })}
          </ul>
        ) : (
          <p className="m-0 mt-5 text-sm text-ink-muted">Không có khuôn mặt nào.</p>
        ))}
      {data && tab === "people" &&
        (people.length ? (
          <ul className="m-0 mt-5 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 p-0">
            {people.map((group) => (
              <PersonCard key={group.person.id} group={group} onOpen={() => onOpenPerson(group.person.id)} />
            ))}
          </ul>
        ) : (
          <p className="m-0 mt-5 text-sm text-ink-muted">
            {keyword ? "Không tìm thấy người phù hợp." : "Không có khuôn mặt nào."}
          </p>
        ))}
      {viewer}
    </>
  );
}

function GroupCard({
  group,
  persons,
  canManage,
  busy,
  onOpen,
  onConfirm,
  onReject,
}: {
  group: FaceGroup;
  persons: PickablePerson[];
  canManage: boolean;
  busy: boolean;
  onOpen: (face: FaceReviewItem) => void;
  onConfirm: (personId: string) => void;
  onReject: () => void;
}) {
  const [chosen, setChosen] = useState(group.suggested?.id ?? "");
  const shown = group.faces.slice(0, PREVIEW);
  const more = group.faces.length - shown.length;
  const name = persons.find((person) => person.id === chosen)?.fullName ?? group.suggested?.fullName ?? "";
  return (
    // Một cột co được (minmax(0,1fr)): tên dài trong ô chọn người không đẩy thẻ rộng ra.
    <li className={`${surfaceCardClass} grid min-w-0 grid-cols-1 content-start gap-3 p-4`} aria-busy={busy}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {shown.map((face) => (
          <button
            key={face.id}
            type="button"
            onClick={() => onOpen(face)}
            className="cursor-pointer rounded-full border-0 bg-transparent p-0"
            aria-label="Xem ảnh"
          >
            <FaceThumb box={face.box} image={face.image} size={56} />
          </button>
        ))}
        {more > 0 && <span className="text-sm text-ink-subtle">+{more}</span>}
      </div>
      {canManage ? (
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <PersonPicker label="Người trong ảnh" placeholder="Chọn người" persons={persons} value={chosen} disabled={busy} onChange={setChosen} />
          </div>
          <button
            type="button"
            className={confirmClass}
            disabled={busy || !chosen}
            onClick={() => onConfirm(chosen)}
            aria-label={name ? `Xác nhận là ${name}` : "Xác nhận"}
            title="Xác nhận"
          >
            <Check size={17} />
          </button>
          <button
            type="button"
            className={rejectClass}
            disabled={busy}
            onClick={onReject}
            aria-label={group.suggested ? `Không phải ${group.suggested.fullName}` : "Bỏ qua"}
            title={group.suggested ? "Không phải" : "Bỏ qua"}
          >
            <X size={17} />
          </button>
        </div>
      ) : (
        group.suggested && (
          <span className="flex items-center gap-1.5 text-sm text-ink-muted">
            <CodeBadge code={group.suggested.code} />
            <span className="truncate">{group.suggested.fullName}</span>
          </span>
        )
      )}
    </li>
  );
}

function PersonCard({ group, onOpen }: { group: FacePersonGroup; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`${surfaceCardClass} grid w-full cursor-pointer justify-items-center gap-2 p-3 text-ink hover:border-focus`}
      >
        <FaceThumb box={group.cover.box} image={group.cover.image} size={88} />
        <span className="max-w-full truncate text-sm font-semibold">{personLabel(group.person)}</span>
        <span className="text-xs text-ink-subtle">{group.count} ảnh</span>
      </button>
    </li>
  );
}

/** Ảnh của một người đã xác nhận. Trưởng họ hủy được nhận diện từng ảnh. */
function PersonPhotos({
  treeId,
  personId,
  name,
  code,
  cover,
  onBack,
  onOpen,
  onUnassign,
  busy,
}: {
  treeId: string;
  personId: string;
  name: string;
  code?: number | null;
  cover?: FacePersonGroup["cover"] | undefined;
  onBack: () => void;
  onOpen: (assets: ArchiveAsset[], index: number, boxes: Map<string, FaceBox>) => void;
  onUnassign: (faceId: string) => void;
  busy: Set<string>;
}) {
  const photos = useQuery({
    queryKey: [...facesKey(treeId), "person", personId],
    queryFn: () => getPersonFaces(treeId, personId),
  });
  const list = photos.data?.photos ?? [];
  const assets = list.map((photo) => photo.asset);
  return (
    <>
      <header className="mb-5 flex min-h-12 items-center gap-3">
        <button type="button" onClick={onBack} className={backClass} aria-label="Quay lại" title="Quay lại">
          <ArrowLeft size={20} />
        </button>
        {cover ? (
          <FaceThumb box={cover.box} image={cover.image} size={56} label={name} />
        ) : (
          <span className="size-14 shrink-0 rounded-full bg-neutral-200" />
        )}
        <h1 className="m-0 min-w-0 flex-1 truncate font-display text-xl font-semibold">
          <Link to={`/trees/${treeId}/persons/${personId}`} className="text-ink no-underline hover:text-accent-deep hover:underline">
            {personLabel({ fullName: name, code })}
          </Link>
        </h1>
      </header>
      {photos.isLoading && <LoadingLine text="Đang tải…" />}
      {photos.isError && <p className="m-0 text-sm text-[#8d3d32]">{errorText(photos.error)}</p>}
      {photos.isSuccess && !list.length && (
        <p className="m-0 flex items-center gap-2 text-sm text-ink-muted">
          <ScanFace size={16} /> Không có ảnh nào.
        </p>
      )}
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2 p-0">
        {list.map((photo, index) => (
          <li key={photo.faceId} className="group relative">
            <button
              type="button"
              onClick={() => onOpen(assets, index, new Map(list.map((item) => [item.asset.id, item.box])))}
              className="block aspect-square w-full cursor-pointer overflow-hidden rounded-lg border-0 bg-neutral-200 p-0"
              aria-label={photo.asset.title ?? "Xem ảnh"}
            >
              <img src={photo.asset.thumbnailUrl ?? photo.asset.url ?? ""} alt="" loading="lazy" className="size-full object-cover" />
            </button>
            {photos.data?.canManage && (
              <button
                type="button"
                disabled={busy.has(photo.faceId)}
                onClick={() => onUnassign(photo.faceId)}
                className="absolute top-1.5 right-1.5 grid size-8 cursor-pointer place-items-center rounded-full border border-[#e5b5ad] bg-[#fff4f2] text-[#a33d32] opacity-0 shadow transition-opacity group-hover:opacity-100 focus:opacity-100 disabled:opacity-45"
                aria-label={`Bỏ ảnh khỏi ${name}`}
                title="Bỏ ảnh"
              >
                <X size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
