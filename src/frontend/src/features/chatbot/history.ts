import type {
  ChatAbout,
  ChatChoice,
  ChatFeedbackValue,
  ChatPersonRef,
  ChatPhotoRef,
  ChatStoredMessage,
} from "@family-tree/shared-types";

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
  id: string;
  role: "user" | "assistant";
  text: string;
  status: "streaming" | "done" | "error" | "stopped";
  toolLabel?: string;
  persons?: ChatPersonRef[];
  image?: string;
  hasImage?: boolean;
  fileName?: string;
  about?: ChatAbout;
  choices?: ChatChoice[];
  photos?: ChatPhotoRef[];
  feedback?: ChatFeedbackValue | null;
  createdAt?: string;
};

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

export function activeChoices(messages: ChatMessage[]) {
  const last = messages.at(-1);
  return last?.role === "assistant" && last.status === "done" && last.choices?.length
    ? { messageId: last.id, choices: last.choices }
    : null;
}

export function withServerIds(
  messages: ChatMessage[],
  ids: Record<string, string>,
): ChatMessage[] {
  return messages.map((m) => (ids[m.id] ? { ...m, id: ids[m.id]! } : m));
}
