/**
 * Bộ ảnh khuôn mặt của seed họ Lê Đình (sinh bởi select-photos.ts). Ảnh Wikimedia Commons, người
 * đóng vai họ Lê Đình. Đáp án `people` dùng cho seed, lệnh `faces:eval` và test.
 */
import { readFileSync } from "node:fs";

export type FacePhotoRole =
  /** Ảnh hồ sơ công khai; ảnh `bootstrap` là mẫu đầu tiên trưởng họ xác nhận. */
  | "profile"
  /** Ảnh hồ sơ đang ẩn: không được nhận diện. */
  | "profile-hidden"
  /** Ảnh một người trong kho lưu trữ (hoặc người ngoài họ nếu `people` rỗng). */
  | "archive"
  /** Ảnh nhiều người: vào sự kiện hoặc album. */
  | "group"
  /** Không ghi vào DB: ảnh để hỏi chatbot "đây là ai". */
  | "chat";

export type FacePhoto = {
  id: string;
  role: FacePhotoRole;
  /** Người họ Lê Đình có trong ảnh (key của le-dinh-family.ts). Mặt khác là người ngoài họ. */
  people: string[];
  bootstrap?: string;
  /** Số mặt đủ rõ khi chọn ảnh. */
  faces: number;
  url: string;
  width: number;
  height: number;
  bytes: number;
  /** Trang mô tả trên Commons. */
  source: string;
  license: string;
  author: string;
  commonsTitle: string;
  cast: string[];
};

export const FACE_PHOTOS: FacePhoto[] = (
  JSON.parse(readFileSync(new URL("./manifest.json", import.meta.url), "utf8")) as { photos: FacePhoto[] }
).photos;
