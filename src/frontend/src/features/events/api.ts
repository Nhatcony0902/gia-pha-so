import type {
  AddEventGuestsInput,
  AddEventMediaInput,
  CloudinarySignature,
  EventComment,
  EventCommentInput,
  EventCommentsResponse,
  EventCoverInput,
  FamilyEventDetail,
  FamilyEventInput,
  FamilyEventUpdateInput,
  NotificationListResponse,
  ReactionInput,
  ReactionListResponse,
  ReactionSummary,
  ReactionType,
  TimelineResponse,
} from "@family-tree/shared-types";
import { apiDelete, apiGet, apiPatch, apiPost } from "../../lib/api/client";

/** Chọn cảm xúc cho sự kiện (null là bỏ cảm xúc). */
export const setEventReaction = (treeId: string, eventId: string, type: ReactionType | null) =>
  type
    ? apiPost<ReactionSummary>(`/trees/${treeId}/events/${eventId}/reaction`, {
        type,
      } satisfies ReactionInput)
    : apiDelete<ReactionSummary>(`/trees/${treeId}/events/${eventId}/reaction`);
/** Ai đã bày tỏ cảm xúc với sự kiện, hoặc với bình luận `commentId`. */
export const getReactionList = (treeId: string, eventId: string, commentId?: string) =>
  apiGet<ReactionListResponse>(
    commentId
      ? `/trees/${treeId}/events/${eventId}/comments/${commentId}/reactions`
      : `/trees/${treeId}/events/${eventId}/reactions`,
  );
export const getEventComments = (treeId: string, eventId: string) =>
  apiGet<EventCommentsResponse>(`/trees/${treeId}/events/${eventId}/comments`);
export const addEventComment = (treeId: string, eventId: string, body: EventCommentInput) =>
  apiPost<EventComment>(`/trees/${treeId}/events/${eventId}/comments`, body);
export const deleteEventComment = (treeId: string, eventId: string, commentId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/events/${eventId}/comments/${commentId}`);
export const setCommentReaction = (
  treeId: string,
  eventId: string,
  commentId: string,
  type: ReactionType | null,
) => {
  const path = `/trees/${treeId}/events/${eventId}/comments/${commentId}/reaction`;
  return type
    ? apiPost<ReactionSummary>(path, { type } satisfies ReactionInput)
    : apiDelete<ReactionSummary>(path);
};

export const getTimeline = (treeId: string) =>
  apiGet<TimelineResponse>(`/trees/${treeId}/timeline`);
export const createEvent = (treeId: string, body: FamilyEventInput) =>
  apiPost<{ id: string }>(`/trees/${treeId}/events`, body);
export const getEvent = (treeId: string, eventId: string) =>
  apiGet<FamilyEventDetail>(`/trees/${treeId}/events/${eventId}`);
export const updateEvent = (
  treeId: string,
  eventId: string,
  body: FamilyEventUpdateInput,
) => apiPatch<FamilyEventDetail>(`/trees/${treeId}/events/${eventId}`, body);
export const deleteEvent = (treeId: string, eventId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/events/${eventId}`);
export const addEventGuests = (
  treeId: string,
  eventId: string,
  body: AddEventGuestsInput,
) =>
  apiPost<FamilyEventDetail>(`/trees/${treeId}/events/${eventId}/guests`, body);
export const deleteEventGuest = (
  treeId: string,
  eventId: string,
  guestId: string,
) =>
  apiDelete<{ success: true }>(
    `/trees/${treeId}/events/${eventId}/guests/${guestId}`,
  );
export const acceptEventInvitation = (treeId: string, eventId: string) =>
  apiPost<FamilyEventDetail>(
    `/trees/${treeId}/events/${eventId}/guests/accept`,
  );
export const declineEventInvitation = (treeId: string, eventId: string) =>
  apiPost<FamilyEventDetail>(
    `/trees/${treeId}/events/${eventId}/guests/decline`,
  );
export const getEventUploadSignature = (treeId: string, eventId: string) =>
  apiPost<CloudinarySignature>(
    `/trees/${treeId}/events/${eventId}/uploads/signature`,
  );
export const addEventMedia = (
  treeId: string,
  eventId: string,
  body: AddEventMediaInput,
) => apiPost(`/trees/${treeId}/events/${eventId}/media`, body);
export const deleteEventMedia = (
  treeId: string,
  eventId: string,
  mediaId: string,
) =>
  apiDelete<{ success: true }>(
    `/trees/${treeId}/events/${eventId}/media/${mediaId}`,
  );
export const setEventCover = (
  treeId: string,
  eventId: string,
  body: EventCoverInput,
) =>
  apiPatch<FamilyEventDetail>(
    `/trees/${treeId}/events/${eventId}/cover`,
    body,
  );
export const deleteEventCover = (treeId: string, eventId: string) =>
  apiDelete<FamilyEventDetail>(`/trees/${treeId}/events/${eventId}/cover`);

export const uploadEventFile = async (treeId: string, eventId: string, file: File) =>
  uploadSigned(await getEventUploadSignature(treeId, eventId), file);

/** Tải tệp đính kèm bình luận lên Cloudinary (thư mục bình luận của sự kiện). */
export const uploadCommentFile = async (
  treeId: string,
  eventId: string,
  file: File,
  signal?: AbortSignal,
) =>
  uploadSigned(
    await apiPost<CloudinarySignature>(
      `/trees/${treeId}/events/${eventId}/comments/uploads/signature`,
    ),
    file,
    signal,
  );

async function uploadSigned(signed: CloudinarySignature, file: File, signal?: AbortSignal) {
  const body = new FormData();
  body.set("file", file);
  body.set("api_key", signed.apiKey);
  body.set("timestamp", String(signed.timestamp));
  body.set("signature", signed.signature);
  body.set("folder", signed.folder);
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${signed.cloudName}/auto/upload`,
    { method: "POST", body, ...(signal ? { signal } : {}) },
  );
  if (!response.ok) throw new Error("Không thể tải tệp lên Cloudinary");
  return response.json() as Promise<{
    secure_url: string;
    public_id: string;
    resource_type: "image" | "video" | "raw";
    original_filename?: string;
    width?: number;
    height?: number;
    format?: string;
    bytes?: number;
  }>;
}

export const getNotifications = () =>
  apiGet<NotificationListResponse>("/notifications");
export const readNotification = (notificationId: string) =>
  apiPatch<{ success: true }>(`/notifications/${notificationId}/read`, {});
export const readAllNotifications = () =>
  apiPatch<{ success: true }>("/notifications/read-all", {});
