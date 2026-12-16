import type { AssetFace, FaceBox } from "@family-tree/shared-types";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { facesKey, getAssetFaces } from "./api";
import { faceOverlayStyle, faceSquareStyle } from "./face-crop";

export function useAssetFaces(treeId: string | undefined, assetId: string, enabled: boolean) {
  const query = useQuery({
    queryKey: [...facesKey(treeId ?? ""), "asset", assetId],
    queryFn: () => getAssetFaces(treeId!, assetId),
    enabled: Boolean(treeId && enabled),
    retry: false,
  });
  return query.data?.faces ?? [];
}

export function FaceFocus({ box, width, height }: { box: FaceBox; width: number | null; height: number | null }) {
  return (
    <span
      aria-hidden="true"
      style={faceSquareStyle(box, width, height)}
      className="pointer-events-none absolute rounded-md border-[3px] border-accent shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
    />
  );
}

export function FaceOverlay({ treeId, faces }: { treeId: string; faces: AssetFace[] }) {
  return (
    <>
      {faces.map((face) => (
        <Link
          key={face.id}
          to={`/trees/${treeId}/persons/${face.person.id}`}
          style={faceOverlayStyle(face.box)}
          className="absolute rounded-md border-2 border-white/85 shadow-[0_0_0_1px_rgba(0,0,0,0.35)] no-underline hover:border-accent"
          aria-label={face.person.fullName}
          title={face.person.fullName}
        >
          <span className="absolute top-full left-1/2 mt-1 max-w-[12rem] -translate-x-1/2 truncate rounded bg-black/65 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-white">
            {face.person.fullName}
          </span>
        </Link>
      ))}
    </>
  );
}
