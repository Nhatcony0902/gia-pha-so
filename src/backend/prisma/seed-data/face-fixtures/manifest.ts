import { readFileSync } from "node:fs";

export type FacePhotoRole =
  | "profile"
  | "profile-hidden"
  | "archive"
  | "group"
  | "chat";

export type FacePhoto = {
  id: string;
  role: FacePhotoRole;
  people: string[];
  bootstrap?: string;
  faces: number;
  url: string;
  width: number;
  height: number;
  bytes: number;
  source: string;
  license: string;
  author: string;
  commonsTitle: string;
  cast: string[];
};

export const FACE_PHOTOS: FacePhoto[] = (
  JSON.parse(readFileSync(new URL("./manifest.json", import.meta.url), "utf8")) as { photos: FacePhoto[] }
).photos;
