import type {
  ChatAbout,
  ChatChoice,
  ChatFeedbackValue,
  ChatPersonRef,
  ChatPhotoRef,
  ChatStoredMessage,
} from "@family-tree/shared-types";

/** Ảnh có mặt người được nhận ra, gom theo người (giữ thứ tự xuất hiện). */
export function photosByPerson(photos: ChatPhotoRef[]) {
  const groups: Array<{ personId: string; name: string; link: string; photos: ChatPhotoRef[] }> = [];
  for (const photo of photos) {
    const group = groups.find((item) => item.personId === photo.personId);
    if (group) group.photos.push(photo);
    else groups.push({ personId: photo.personId, name: photo.name, link: photo.link, photos: [photo] });
  }
  return groups;
}

export type ChatMessage = {
  /** Id trên máy chủ (có sau sự kiện `start`), hoặc id tạm khi chưa lưu. */
  id: string;
  role: "user" | "assistant";
  text: string;
  status: "streaming" | "done" | "error" | "stopped";
  /** Trạng thái tool đang chạy ("Đang xác định quan hệ…"). */
  toolLabel?: string;
  persons?: ChatPersonRef[];
  /** Ảnh nhỏ (data URL) của ảnh gửi kèm, chỉ có trong tab đã gửi. Máy chủ không lưu ảnh. */
  image?: string;
  /** Câu hỏi có kèm ảnh (vẫn biết sau khi tải lại trang, dù không còn ảnh nhỏ). */
  hasImage?: boolean;
  /** Tên tệp gửi kèm câu hỏi (tệp không được lưu trên máy chủ). */
  fileName?: string;
  /** Câu hỏi gửi khi đang hỏi về một người/sự kiện (chỉ trong tab đã gửi), để "Hỏi lại" gửi lại đúng. */
  about?: ChatAbout;
  /** Chatbot hỏi lại: `text` là câu hỏi lại, mỗi lựa chọn hiện thành một nút. */
  choices?: ChatChoice[];
  /** Ảnh có mặt người chatbot nhận ra trong ảnh gửi kèm. */
  photos?: ChatPhotoRef[];
  feedback?: ChatFeedbackValue | null;
  /** Thời điểm hỏi / trả lời (ISO). Tin vừa gửi lấy giờ máy, tin tải lại lấy giờ máy chủ. */
  createdAt?: string;
};

/** Tin nhắn đã lưu trên máy chủ thành tin nhắn hiển thị. */
export function fromStored(
  message: ChatStoredMessage,
  thumbnail?: string,
): ChatMessage {
  return {
    id: message.id,
    role: message.role,
    text: message.text,
    status: message.status,
    ...(message.persons.length ? { persons: message.persons } : {}),
    ...(message.choices?.length ? { choices: message.choices } : {}),
    ...(message.photos?.length ? { photos: message.photos } : {}),
    ...(message.hasImage ? { hasImage: true } : {}),
    ...(message.fileName ? { fileName: message.fileName } : {}),
    ...(thumbnail ? { image: thumbnail } : {}),
    feedback: message.feedback,
    createdAt: message.createdAt,
  };
}

/** Nút lựa chọn chỉ bấm được ở câu trả lời cuối cùng, khi nó đã xong. */
export function activeChoices(messages: ChatMessage[]) {
  const last = messages.at(-1);
  return last?.role === "assistant" && last.status === "done" && last.choices?.length
    ? { messageId: last.id, choices: last.choices }
    : null;
}

/** Đổi id tạm của câu hỏi và câu trả lời thành id trên máy chủ (sự kiện `start`). */
export function withServerIds(
  messages: ChatMessage[],
  ids: Record<string, string>,
): ChatMessage[] {
  return messages.map((m) => (ids[m.id] ? { ...m, id: ids[m.id]! } : m));
}
