import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ArchiveAsset,
  EventCategory,
  EventGuest,
  FamilyEventDetail,
  FamilyEventInput,
  GeoPoint,
  ReactionType,
} from "@family-tree/shared-types";
import {
  CalendarClock,
  CalendarPlus,
  Camera,
  Check,
  CircleCheck,
  CircleX,
  Clock3,
  Edit3,
  ImagePlus,
  Images,
  Mail,
  MapPin,
  MessageCircle,
  MoonStar,
  ScrollText,
  Search,
  Send,
  Trash2,
  Undo2,
  Upload,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { useActiveTree } from "../components/navigation/useActiveTree";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { useNotifications } from "../app/providers/NotificationProvider";
import {
  addEventGuests,
  addEventMedia,
  acceptEventInvitation,
  createEvent,
  deleteEvent,
  deleteEventGuest,
  declineEventInvitation,
  getEvent,
  getTimeline,
  setEventCover,
  setEventReaction,
  updateEvent,
  uploadEventFile,
} from "../features/events/api";
import {
  categoryIcon,
  categoryLabel,
  categoryTone,
  eventCategories,
  timelineIcon,
} from "../features/events/constants";
import { dateFormat, dateTimeText, lunarOf, timeFormat } from "../features/events/dates";
import { EventComments, patchTimelineEvent } from "../features/events/EventComments";
import { ReactionButton, ReactionCounts, applyReaction } from "../features/events/Reactions";
import { AiAssistButton } from "../features/ai-assist/AiAssistButton";
import { localDateTimeText } from "../features/ai-assist/assist-context";
import { deleteAsset, getArchive } from "../features/archive/api";
import { assetTitle, documentIcon, fileSize } from "../features/archive/asset-utils";
import { AssetTile } from "../features/archive/AssetTile";
import { AssetViewer } from "../features/archive/AssetViewer";
import { LocationMap } from "../features/location/LocationMap";
import { LocationPicker } from "../features/location/LocationPicker";
import { MapLink } from "../features/location/MapLink";
import { googleMapsSearchUrl, suggestPlaces } from "../features/location/geo";
import { CardHeader } from "../features/overview/CardHeader";
import { Avatar } from "../components/ui/Avatar";
import { Badge, type BadgeTone } from "../components/ui/Badge";
import { EmptyList } from "../components/ui/EmptyList";
import { MetaRow } from "../components/ui/MetaRow";
import { RequiredMark } from "../components/ui/RequiredMark";
import { Select } from "../components/ui/Select";
import { getTreeMembers } from "../features/sharing/api";
import { getTreePersons } from "../features/family-tree/api";
import { StyledCheckbox } from "../features/family-tree/ListFilterControls";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
  formTextareaClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

const pageHeaderClass =
  "z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8";
const hintClass = "m-0 text-sm text-ink-subtle";
/** Nút nổi trên ảnh đại diện: nền trắng mờ để đọc được trên mọi ảnh (giống trang Tổng quan). */
const coverButtonClass =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/50 bg-white/55 px-3 text-sm font-semibold text-ink shadow-[0_2px_8px_rgba(16,34,30,0.18)] backdrop-blur-sm transition-colors hover:bg-white/80 disabled:cursor-not-allowed disabled:opacity-60";
const smallButtonBase =
  "inline-flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-control border px-2 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-55";
const smallSecondaryButtonClass = `${smallButtonBase} border-outline bg-transparent text-ink-soft hover:not-disabled:bg-surface-hover`;
const smallDangerButtonClass = `${smallButtonBase} border-[#d9a49d] bg-[#fff8f6] text-[#a33d32] hover:not-disabled:bg-[#fdebe8]`;
const fieldErrorClass = "text-xs font-medium text-[#b5412f]";
const subsectionLabelClass = "m-0 text-xs font-bold tracking-wide text-ink-subtle uppercase";

type EventFormState = {
  title: string;
  /** BIRTH, DEATH: sự kiện ngày sinh, ngày mất (chỉ xem, không có trong ô Phân loại). */
  category: FamilyEventDetail["category"];
  description: string;
  location: string;
  locationPoint: GeoPoint | null;
  startAt: string;
  endAt: string;
};

const localInputValue = (value?: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const toIso = (value: string) => new Date(value).toISOString();

const nextMinuteInputValue = (value?: string) => {
  const date = value ? new Date(value) : new Date();
  date.setSeconds(0, 0);
  date.setMinutes(date.getMinutes() + 1);
  return localInputValue(date.toISOString());
};

const emptyForm: EventFormState = {
  title: "",
  category: "DEATH_ANNIVERSARY",
  description: "",
  location: "",
  locationPoint: null,
  startAt: "",
  endAt: "",
};

const toForm = (event: FamilyEventDetail): EventFormState => ({
  title: event.title,
  category: event.category,
  description: event.description ?? "",
  location: event.location ?? "",
  locationPoint: event.locationPoint,
  startAt: localInputValue(event.startAt),
  endAt: localInputValue(event.endAt),
});

const toPayload = (form: EventFormState): FamilyEventInput => ({
  title: form.title.trim(),
  // Chỉ sự kiện thường được sửa, nên phân loại luôn là EventCategory.
  category: form.category as EventCategory,
  description: form.description.trim() || null,
  location: form.location.trim() || null,
  locationPoint: form.locationPoint,
  startAt: toIso(form.startAt),
  endAt: toIso(form.endAt),
});

const eventDateErrors = (form: EventFormState) => {
  const errors: { startAt: string | null; endAt: string | null } = {
    startAt: null,
    endAt: null,
  };
  if (!form.startAt) return errors;
  const startAt = new Date(form.startAt);
  if (Number.isNaN(startAt.getTime())) {
    errors.startAt = "Thời gian bắt đầu không hợp lệ.";
  } else if (startAt <= new Date()) {
    errors.startAt = "Thời gian bắt đầu không hợp lệ.";
  }
  if (form.endAt) {
    const endAt = new Date(form.endAt);
    if (
      Number.isNaN(endAt.getTime()) ||
      (!Number.isNaN(startAt.getTime()) && endAt <= startAt)
    ) {
      errors.endAt = "Thời gian kết thúc không hợp lệ.";
    }
  }
  return errors;
};

type EventStatus = "Chưa diễn ra" | "Đang diễn ra" | "Đã kết thúc";

const eventStatus = (startAt: string, endAt: string | null): EventStatus => {
  const now = Date.now();
  if (new Date(startAt).getTime() > now) return "Chưa diễn ra";
  if (endAt && new Date(endAt).getTime() <= now) return "Đã kết thúc";
  return "Đang diễn ra";
};

const statusTone: Record<EventStatus, BadgeTone> = {
  "Chưa diễn ra": "accent",
  "Đang diễn ra": "success",
  "Đã kết thúc": "neutral",
};

/** Màu, biểu tượng của từng trạng thái trả lời lời mời (khách mời và khung lời mời của mình). */
const guestStatusMeta: Record<
  EventGuest["status"],
  { tone: BadgeTone; Icon: typeof CircleCheck; color: string }
> = {
  ACCEPTED: { tone: "success", Icon: CircleCheck, color: "#4f9a68" },
  PENDING: { tone: "accent", Icon: Clock3, color: "#d7a95d" },
  DECLINED: { tone: "danger", Icon: CircleX, color: "#c4655a" },
};

/** Khung lời mời của mình: vàng là chưa trả lời, xanh là tham gia, đỏ là từ chối (giống Badge). */
const invitationToneClass: Record<EventGuest["status"], string> = {
  PENDING: "border-[#ecd3a6] bg-[#fff4e0] text-[#7a571e]",
  ACCEPTED: "border-[#bfdcc9] bg-[#eaf6ee] text-[#2f6b45]",
  DECLINED: "border-[#ecc2bb] bg-[#fdf0ed] text-[#a33d32]",
};

const wholeDayFormat = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
/** "Thứ Tư, 09/12/1950": ngày của sự kiện cả ngày (ngày sinh, ngày mất). */
const wholeDayText = (date: Date) => {
  const text = wholeDayFormat.format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** "05/12/2026 09:00" cho ô chỉ xem. */
const viewDateTime = (date: Date) => `${dateFormat.format(date)} ${timeFormat.format(date)}`;

/** Giá trị ô datetime-local, hoặc rỗng nếu chưa nhập hay không hợp lệ. */
const parsedInput = (value: string) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Ảnh mặc định khi sự kiện chưa có ảnh đại diện: nền kem và biểu tượng phân loại. */
function DefaultEventCover({ category }: { category: FamilyEventDetail["category"] }) {
  const Icon = timelineIcon[category];
  return (
    <span className="grid size-full place-items-center bg-[linear-gradient(135deg,#f7f0e2_0%,#eef3ee_55%,#e3ede8_100%)]">
      <span
        className="grid size-20 place-items-center rounded-full bg-white/85 shadow-[0_6px_20px_rgba(160,110,43,0.18)]"
        style={{ color: categoryTone[category] }}
      >
        <Icon size={34} />
      </span>
    </span>
  );
}

function CategoryPill({ category }: { category: FamilyEventDetail["category"] }) {
  const Icon = timelineIcon[category];
  const tone = categoryTone[category];
  return (
    <span
      className="inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
      style={{ color: tone, borderColor: `${tone}40`, backgroundColor: `${tone}12` }}
    >
      <Icon size={12} className="shrink-0" aria-hidden="true" />
      {categoryLabel[category]}
    </span>
  );
}

export function EventDetailPage() {
  const { treeId = "", eventId = "" } = useParams();
  const isCreating = eventId === "new";
  const navigate = useNavigate();
  const client = useQueryClient();
  const notice = useNotifications();
  const { user } = useAuth();
  const { tree: activeTree } = useActiveTree();
  /** Gợi ý địa điểm của dòng họ (quê gốc, nhà thờ họ ở trang Tổng quan) khi chọn địa điểm. */
  const locationPresets = activeTree?.originPlace?.trim()
    ? [
        {
          label: activeTree.originPlace.trim(),
          description: activeTree.location
            ? `${activeTree.name} · có ghim bản đồ`
            : activeTree.name,
          point: activeTree.location,
        },
      ]
    : [];
  const fileRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const guestPickerRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(isCreating);
  const [form, setForm] = useState<EventFormState>(() => ({ ...emptyForm }));
  const [guestPickerOpen, setGuestPickerOpen] = useState(false);
  const [selectedGuestEmails, setSelectedGuestEmails] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [removingAssets, setRemovingAssets] = useState(false);
  /** Vị trí tư liệu đang mở trong trình xem. */
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [pendingCover, setPendingCover] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);
  const [statusVersion, setStatusVersion] = useState(0);
  const event = useQuery({
    queryKey: ["event", treeId, eventId],
    queryFn: () => getEvent(treeId, eventId),
    enabled: Boolean(treeId && eventId && !isCreating),
  });
  const creationContext = useQuery({
    queryKey: ["timeline", treeId],
    queryFn: () => getTimeline(treeId),
    enabled: Boolean(treeId && isCreating),
  });
  const members = useQuery({
    queryKey: ["tree-members", treeId],
    queryFn: () => getTreeMembers(treeId),
    enabled: Boolean(event.data?.canEdit),
  });
  const persons = useQuery({
    queryKey: ["tree-persons", treeId],
    queryFn: () => getTreePersons(treeId),
    enabled: Boolean(event.data?.canEdit),
  });
  useEffect(() => {
    if (event.data) setForm(toForm(event.data));
  }, [event.data]);
  useEffect(
    () => () => {
      if (pendingCover) URL.revokeObjectURL(pendingCover.previewUrl);
    },
    [pendingCover],
  );
  useEffect(() => {
    if (!event.data?.startAt) return;
    const now = Date.now();
    const nextTransition = [event.data.startAt, event.data.endAt]
      .filter((value): value is string => Boolean(value))
      .map((value) => new Date(value).getTime())
      .filter((value) => value > now)
      .sort((left, right) => left - right)[0];
    if (!nextTransition) return;
    const timer = window.setTimeout(
      () => {
        setStatusVersion((current) => current + 1);
        void event.refetch();
      },
      Math.min(nextTransition - now + 100, 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [event.data?.endAt, event.data?.startAt, event.refetch, statusVersion]);
  useEffect(() => {
    if (!guestPickerOpen) return;
    const close = (pointerEvent: PointerEvent) => {
      if (!guestPickerRef.current?.contains(pointerEvent.target as Node)) {
        setGuestPickerOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [guestPickerOpen]);
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["event", treeId, eventId] }),
      client.invalidateQueries({ queryKey: ["timeline", treeId] }),
      client.invalidateQueries({ queryKey: ["app-notifications"] }),
    ]);
  };
  const update = useMutation({
    mutationFn: async (body: FamilyEventInput) => {
      const updated = await updateEvent(treeId, eventId, body);
      if (!pendingCover) return updated;
      const uploaded = await uploadEventFile(
        treeId,
        eventId,
        pendingCover.file,
      );
      if (uploaded.resource_type !== "image")
        throw new Error("Tệp tải lên không phải là hình ảnh");
      return setEventCover(treeId, eventId, {
        url: uploaded.secure_url,
        publicId: uploaded.public_id,
      });
    },
    onSuccess: async () => {
      await refresh();
      setPendingCover(null);
      if (coverRef.current) coverRef.current.value = "";
      setEditing(false);
      notice.toast("Đã cập nhật sự kiện", "success");
    },
    onError: (error) => notice.alert("Không thể cập nhật", errorText(error)),
  });
  const create = useMutation({
    mutationFn: async (body: FamilyEventInput) => {
      const created = await createEvent(treeId, body);
      if (!pendingCover) return created;
      const uploaded = await uploadEventFile(treeId, created.id, pendingCover.file);
      if (uploaded.resource_type !== "image")
        throw new Error("Tệp tải lên không phải là hình ảnh");
      await setEventCover(treeId, created.id, {
        url: uploaded.secure_url,
        publicId: uploaded.public_id,
      });
      return created;
    },
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({ queryKey: ["timeline", treeId] });
      setPendingCover(null);
      if (coverRef.current) coverRef.current.value = "";
      notice.toast("Đã tạo sự kiện", "success");
      navigate(`/trees/${treeId}/events/${id}`, { replace: true });
      setEditing(false);
    },
    onError: (error) => notice.alert("Không thể tạo sự kiện", errorText(error)),
  });
  const addGuests = useMutation({
    mutationFn: (emails: string[]) =>
      addEventGuests(treeId, eventId, { emails }),
    onSuccess: async () => {
      await refresh();
      setSelectedGuestEmails([]);
      setGuestPickerOpen(false);
      notice.toast("Đã gửi lời mời tham gia sự kiện", "success");
    },
    onError: (error) =>
      notice.alert("Không thể thêm khách mời", errorText(error)),
  });
  const removeGuest = useMutation({
    mutationFn: (guestId: string) => deleteEventGuest(treeId, eventId, guestId),
    onSuccess: refresh,
    onError: (error) =>
      notice.alert("Không thể xóa khách mời", errorText(error)),
  });
  const confirmGuestRemoval = async (guest: FamilyEventDetail["guests"][number]) => {
    const pending = guest.status === "PENDING";
    const confirmed = await notice.confirm(
      pending ? "Thu hồi lời mời?" : "Xóa người khỏi sự kiện?",
      pending
        ? `Lời mời gửi đến ${guest.email} sẽ bị thu hồi.`
        : `${guest.name ?? guest.email} sẽ bị xóa khỏi danh sách người tham gia.`,
    );
    if (confirmed) removeGuest.mutate(guest.id);
  };
  const reinviteGuest = async (guest: FamilyEventDetail["guests"][number]) => {
    const confirmed = await notice.confirm(
      "Mời lại thành viên?",
      `Một thông báo mời tham gia mới sẽ được gửi đến ${guest.email}.`,
    );
    if (confirmed) addGuests.mutate([guest.email]);
  };
  const acceptInvitation = useMutation({
    mutationFn: () => acceptEventInvitation(treeId, eventId),
    onSuccess: async () => {
      await refresh();
      notice.toast("Bạn đã chấp nhận tham gia sự kiện", "success");
    },
    onError: (error) =>
      notice.alert("Không thể chấp nhận lời mời", errorText(error)),
  });
  const declineInvitation = useMutation({
    mutationFn: () => declineEventInvitation(treeId, eventId),
    onSuccess: async () => {
      await refresh();
      notice.toast("Bạn đã từ chối lời mời tham gia sự kiện", "success");
    },
    onError: (error) =>
      notice.alert("Không thể từ chối lời mời", errorText(error)),
  });
  /**
   * Tư liệu của sự kiện đọc qua kho lưu trữ (cùng bảng tư liệu, nguồn Sự kiện) để có người tải
   * lên, quyền sửa, xóa của từng mục, và mở được trong trình xem có bảng thông tin bên phải.
   */
  const mediaQueryKey = ["archive", treeId, "event-media", eventId];
  const media = useQuery({
    queryKey: mediaQueryKey,
    queryFn: () => getArchive(treeId, { eventId, source: "EVENT", sort: "newest", limit: 100 }),
    enabled: Boolean(treeId && eventId && !isCreating && event.data),
  });
  /**
   * Ngày sinh, ngày mất: hồ sơ chỉ có nơi sinh, nơi mất dạng chữ (không có ghim), nên tìm vị trí
   * một lần theo chữ đó để vẽ bản đồ. Nhớ kết quả suốt phiên để không gọi lại dịch vụ bản đồ.
   */
  const milestonePlace = event.data?.milestone ? (event.data.location ?? "").trim() : "";
  const placeSearch = useQuery({
    queryKey: ["place-search", milestonePlace],
    queryFn: ({ signal }) => suggestPlaces(milestonePlace, signal),
    enabled: Boolean(milestonePlace),
    staleTime: Infinity,
    retry: false,
  });
  const refreshMedia = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: mediaQueryKey }),
      client.invalidateQueries({ queryKey: ["archive-summary", treeId] }),
    ]);
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        const uploaded = await uploadEventFile(treeId, eventId, file);
        await addEventMedia(treeId, eventId, {
          url: uploaded.secure_url,
          publicId: uploaded.public_id,
          type: file.type.startsWith("image/") ? "IMAGE" : "DOCUMENT",
          originalName: file.name,
          mimeType: file.type || null,
          format: uploaded.format ?? null,
          bytes: uploaded.bytes ?? file.size,
          width: uploaded.width ?? null,
          height: uploaded.height ?? null,
        });
      }
    },
    onSuccess: async () => {
      await Promise.all([refresh(), refreshMedia()]);
      notice.toast("Đã tải tư liệu lên", "success");
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (error) => notice.alert("Không thể tải tư liệu", errorText(error)),
  });
  /** Cảm xúc: đổi ngay trên trang và trên dòng thời gian, máy chủ trả về thì lấy số chính xác. */
  const setReactions = (reactions: FamilyEventDetail["reactions"]) => {
    client.setQueryData<FamilyEventDetail>(["event", treeId, eventId], (data) =>
      data ? { ...data, reactions } : data,
    );
    patchTimelineEvent(client, treeId, eventId, () => ({ reactions }));
  };
  const react = useMutation({
    mutationFn: (type: ReactionType | null) => setEventReaction(treeId, eventId, type),
    onMutate: (type) => {
      const previous = event.data?.reactions;
      if (previous) setReactions(applyReaction(previous, type));
      return previous;
    },
    onSuccess: (reactions) => setReactions(reactions),
    onError: (error, _, previous) => {
      if (previous) setReactions(previous);
      notice.alert("Không thể bày tỏ cảm xúc", errorText(error));
    },
  });
  const invitedEmails = new Set(
    event.data?.guests.map((guest) => guest.email.toLowerCase()) ?? [],
  );
  const uninvitedMembers = useMemo(
    () =>
      (members.data?.members ?? []).filter(
        (member) => !invitedEmails.has(member.email.toLowerCase()),
      ),
    [members.data?.members, event.data?.guests],
  );
  const selectedMembers = useMemo(() => {
    const selected = new Set(selectedGuestEmails);
    return uninvitedMembers.filter((member) => selected.has(member.email));
  }, [selectedGuestEmails, uninvitedMembers]);
  const invitationOptions = useMemo(() => {
    const accountMembers = members.data?.members ?? [];
    const invited = new Set(
      (event.data?.guests ?? []).map((guest) => guest.email.toLowerCase()),
    );
    const keyword = memberSearch.trim().toLowerCase();
    return (persons.data?.persons ?? [])
      .map((person) => {
        const account = accountMembers.find(
          (member) =>
            member.person?.id === person.id ||
            (person.email != null &&
              member.email.toLowerCase() === person.email.toLowerCase()),
        );
        return {
          id: person.id,
          name: person.preferredName?.trim() || person.fullName,
          email: account?.email ?? person.email,
          inviteEmail: account?.email ?? null,
          avatarUrl: person.avatarUrl ?? account?.avatarUrl ?? null,
          fullName: person.fullName,
          gender: person.gender,
          isDeceased: person.isDeceased,
        };
      })
      .filter(
        (person) =>
          !person.inviteEmail ||
          !invited.has(person.inviteEmail.toLowerCase()),
      )
      .filter(
        (person) =>
          !keyword ||
          `${person.name} ${person.fullName} ${person.email ?? ""}`
            .toLowerCase()
            .includes(keyword),
      );
  }, [
    members.data?.members,
    persons.data?.persons,
    event.data?.guests,
    memberSearch,
  ]);
  const availableInviteEmails = invitationOptions.flatMap((person) =>
    person.inviteEmail ? [person.inviteEmail] : [],
  );
  const allAvailableSelected =
    availableInviteEmails.length > 0 &&
    availableInviteEmails.every((email) => selectedGuestEmails.includes(email));
  const toggleAllAvailable = () => {
    const availableEmails = new Set(availableInviteEmails);
    setSelectedGuestEmails((current) =>
      allAvailableSelected
        ? current.filter((emailAddress) => !availableEmails.has(emailAddress))
        : [...new Set([...current, ...availableEmails])],
    );
  };
  const assets = media.data?.assets ?? [];
  const visualAssets = assets.filter((asset) => asset.kind === "IMAGE" || asset.kind === "VIDEO");
  const fileAssets = assets.filter((asset) => asset.kind !== "IMAGE" && asset.kind !== "VIDEO");
  /** Thứ tự trong trình xem giống thứ tự trên trang: ảnh, video rồi tới tài liệu. */
  const viewerAssets = [...visualAssets, ...fileAssets];
  const openAsset = (asset: ArchiveAsset) =>
    setPreviewIndex(viewerAssets.findIndex((item) => item.id === asset.id));
  /** Chọn nhiều để xóa: chỉ các mục mình xóa được (người tải lên, người tạo sự kiện, trưởng họ). */
  const selectableAssets = assets.filter((asset) => asset.canDelete);
  const selectedAssets = selectableAssets.filter((asset) => selectedIds.has(asset.id));
  const selecting = selectedAssets.length > 0;
  const toggleAsset = (id: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const removeSelectedAssets = async () => {
    const count = selectedAssets.length;
    if (
      !(await notice.confirm(
        `Xóa ${count} mục?`,
        "Các mục đã chọn sẽ bị xóa vĩnh viễn khỏi sự kiện và kho lưu trữ, không khôi phục được.",
        { confirm: "Xóa", cancel: "Quay lại" },
      ))
    )
      return;
    setRemovingAssets(true);
    try {
      const results = await Promise.allSettled(
        selectedAssets.map((asset) => deleteAsset({ treeId }, asset.id)),
      );
      const failed = results.filter((result) => result.status === "rejected").length;
      if (count - failed) notice.toast(`Đã xóa ${count - failed} mục`, "success");
      if (failed)
        notice.alert("Một số mục chưa xóa được", `${failed} mục bị lỗi, hãy thử lại.`);
      setSelectedIds(new Set());
      await Promise.all([refresh(), refreshMedia()]);
    } finally {
      setRemovingAssets(false);
    }
  };

  const pageLoading = isCreating ? creationContext.isLoading : event.isLoading;
  const pageError = isCreating
    ? creationContext.isError ||
      (creationContext.data != null && !creationContext.data.canCreateEvent)
    : event.isError || !event.data;

  if (pageLoading)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page text-ink-muted">
        Đang tải sự kiện…
      </main>
    );
  if (pageError)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page p-6 text-ink">
        <section className={`${surfaceCardClass} grid max-w-md gap-3 p-6 text-center`}>
          <h1 className="m-0 font-display text-xl">
            {isCreating
              ? "Bạn không có quyền tạo sự kiện"
              : "Không thể mở sự kiện"}
          </h1>
          <p className={hintClass}>
            {isCreating
              ? "Trưởng họ cần bật quyền Được tạo sự kiện cho bạn."
              : "Sự kiện không tồn tại, đã bị xóa hoặc bạn không có quyền xem."}
          </p>
          <div className="flex justify-center">
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => navigate(`/trees/${treeId}/timeline`)}
            >
              Về dòng thời gian
            </button>
          </div>
        </section>
      </main>
    );
  const detail = event.data;
  const guestGroups = (
    [
      ["ACCEPTED", "Đã chấp nhận"],
      ["PENDING", "Chờ xác nhận"],
      ["DECLINED", "Đã từ chối"],
    ] as const
  ).map(([status, label]) => ({
    status,
    label,
    guests: (detail?.guests ?? []).filter((guest) => guest.status === status),
  }));
  const treeName =
    detail?.treeName ?? creationContext.data?.tree.name ?? "Gia phả";
  const canManage = isCreating ? true : Boolean(detail?.canManage);
  const canEdit = isCreating ? true : Boolean(detail?.canEdit);
  const canRespondToInvitation = Boolean(
    detail && new Date(detail.startAt) > new Date(),
  );
  const minimumStartAt = nextMinuteInputValue();
  const minimumEndAt = form.startAt
    ? nextMinuteInputValue(form.startAt)
    : undefined;
  const dateErrors = editing
    ? eventDateErrors(form)
    : { startAt: null, endAt: null };
  const hasDateError = Boolean(dateErrors.startAt || dateErrors.endAt);
  const status = detail ? eventStatus(detail.startAt, detail.endAt) : null;
  const creatorName = detail?.createdBy?.name ?? user?.name ?? "Chưa xác định";
  const creatorEmail = detail?.createdBy?.email ?? user?.email ?? "";
  /** Sự kiện ngày sinh, ngày mất: chỉ xem, nội dung lấy từ hồ sơ. */
  const milestone = detail?.milestone ?? null;
  const personPath = milestone ? `/trees/${treeId}/persons/${milestone.person.id}` : "";
  const coverUrl = pendingCover?.previewUrl ?? detail?.coverUrl ?? null;
  const startDate = parsedInput(form.startAt);
  const endDate = parsedInput(form.endAt);
  const startLunar = startDate ? lunarOf(startDate) : null;
  const saving = create.isPending || update.isPending;
  const saveDetails = (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    if (!form.title.trim() || !form.startAt || !form.endAt) return;
    if (hasDateError) return;
    const payload = toPayload(form);
    if (isCreating) create.mutate(payload);
    else update.mutate(payload);
  };
  const cancelEditing = () => {
    if (isCreating) {
      navigate(`/trees/${treeId}/timeline`);
      return;
    }
    if (detail) setForm(toForm(detail));
    setPendingCover(null);
    if (coverRef.current) coverRef.current.value = "";
    setEditing(false);
  };
  const toggleGuest = (email: string) =>
    setSelectedGuestEmails((current) =>
      current.includes(email)
        ? current.filter((item) => item !== email)
        : [...current, email],
    );
  const removeEvent = async () => {
    if (!detail) return;
    if (
      !(await notice.confirm(
        "Xóa sự kiện?",
        "Sự kiện, danh sách khách mời và toàn bộ tư liệu đính kèm sẽ bị xóa khỏi hệ thống.",
      ))
    )
      return;
    try {
      await deleteEvent(treeId, eventId);
      notice.toast("Đã xóa sự kiện", "success");
      navigate(`/trees/${treeId}/timeline`);
    } catch (error) {
      notice.alert("Không thể xóa sự kiện", errorText(error));
    }
  };
  const setField =
    <K extends keyof EventFormState>(key: K) =>
    (value: EventFormState[K]) =>
      setForm((current) => ({ ...current, [key]: value }));

  const heroCard = (
    <section className={`${surfaceCardClass} overflow-hidden max-lg:order-1`}>
      <div className="relative aspect-[16/10] bg-neutral-150">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={`Ảnh đại diện ${form.title || "sự kiện"}`}
            className="size-full object-cover"
          />
        ) : (
          <DefaultEventCover category={form.category} />
        )}
        {editing && canManage && (
          <div className="absolute right-3 bottom-3 flex gap-2">
            {pendingCover && (
              <button
                type="button"
                className={coverButtonClass}
                disabled={saving}
                title="Bỏ ảnh vừa chọn"
                onClick={() => {
                  setPendingCover(null);
                  if (coverRef.current) coverRef.current.value = "";
                }}
              >
                <Undo2 size={16} /> Bỏ ảnh mới
              </button>
            )}
            <label
              className={`${coverButtonClass} ${saving ? "pointer-events-none opacity-60" : ""}`}
            >
              {coverUrl ? <Camera size={16} /> : <ImagePlus size={16} />}
              {coverUrl ? "Thay ảnh đại diện" : "Thêm ảnh đại diện"}
              <input
                ref={coverRef}
                type="file"
                accept="image/*"
                className="hidden"
                disabled={saving}
                onChange={(input) => {
                  const file = input.target.files?.[0];
                  if (!file) return;
                  if (!file.type.startsWith("image/")) {
                    notice.alert(
                      "Ảnh không hợp lệ",
                      "Ảnh đại diện phải là một tệp hình ảnh.",
                    );
                    input.target.value = "";
                    return;
                  }
                  setPendingCover({
                    file,
                    previewUrl: URL.createObjectURL(file),
                  });
                }}
              />
            </label>
          </div>
        )}
      </div>
      <div className="grid gap-4 p-5">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <CategoryPill category={form.category} />
            {status && (
              <Badge tone={statusTone[status]} title="Trạng thái sự kiện">
                {status}
              </Badge>
            )}
          </div>
          <h2
            className={`m-0 font-display text-2xl leading-tight font-semibold break-words ${form.title.trim() ? "text-ink" : "text-ink-subtle"}`}
          >
            {form.title.trim() || "Sự kiện mới"}
          </h2>
          {form.location.trim() && (
            <p className="mt-2 mb-0 flex items-start gap-1.5 text-sm text-ink-muted">
              <MapPin size={15} className="mt-0.5 shrink-0 text-accent-deep" />
              <span className="min-w-0 break-words">{form.location.trim()}</span>
            </p>
          )}
        </div>
        <dl className="m-0 grid gap-2.5 border-t border-neutral-250 pt-4 text-sm">
          {milestone ? (
            // Ngày sinh, ngày mất là sự kiện cả ngày: chỉ hiện ngày.
            <MetaRow Icon={CalendarClock} label="Ngày">
              {startDate ? wholeDayText(startDate) : "—"}
            </MetaRow>
          ) : (
            <>
              <MetaRow
                Icon={CalendarClock}
                label="Bắt đầu"
                title={startDate ? dateTimeText(startDate) : undefined}
              >
                {startDate ? dateTimeText(startDate) : "Chưa chọn"}
              </MetaRow>
              <MetaRow
                Icon={Clock3}
                label="Kết thúc"
                title={endDate ? dateTimeText(endDate) : undefined}
              >
                {endDate ? dateTimeText(endDate) : "Chưa chọn"}
              </MetaRow>
            </>
          )}
          <MetaRow Icon={MoonStar} label="Âm lịch">
            {startLunar
              ? `${startLunar.day}/${startLunar.month}${startLunar.leap ? " nhuận" : ""}/${startLunar.year}`
              : "—"}
          </MetaRow>
          {milestone ? (
            <MetaRow Icon={UserRound} label="Hồ sơ">
              <Link to={personPath} className="text-accent-deep no-underline hover:underline">
                {milestone.person.fullName}
              </Link>
            </MetaRow>
          ) : (
            <MetaRow Icon={UserRound} label="Người tạo" title={creatorEmail || undefined}>
              {creatorName}
            </MetaRow>
          )}
        </dl>
      </div>
    </section>
  );

  const infoCard = (
    <section className={`${surfaceCardClass} p-5 max-lg:order-2`}>
      <CardHeader Icon={ScrollText} title="Thông tin sự kiện" />
      <form
        id="event-details-form"
        className="grid gap-4 md:grid-cols-2"
        onSubmit={saveDetails}
      >
        <label className={`${formLabelClass}`}>
          <span>
            Tên sự kiện
            {editing && <RequiredMark />}
          </span>
          <input
            className={formInputClass}
            disabled={!editing}
            required
            maxLength={200}
            value={form.title}
            onChange={(input) => setField("title")(input.target.value)}
            placeholder="Ví dụ: Giỗ họ năm 2027"
            autoFocus={isCreating}
          />
        </label>
        <div className={formLabelClass}>
          Phân loại
          <Select<EventCategory>
            label="Phân loại sự kiện"
            disabled={!editing}
            value={form.category as EventCategory}
            onChange={setField("category")}
            options={eventCategories.map(([value, label]) => ({
              value,
              label,
              icon: categoryIcon[value],
            }))}
          />
        </div>
        <label className={`${formLabelClass} content-start`}>
          <span>
            Bắt đầu
            {editing && <RequiredMark />}
          </span>
          {/* Chỉ xem: dd/mm/yyyy hh:mm (ô datetime-local hiện theo ngôn ngữ trình duyệt). */}
          {!editing ? (
            <input
              className={formInputClass}
              disabled
              readOnly
              value={startDate ? viewDateTime(startDate) : "Chưa đặt"}
            />
          ) : (
            <input
              id="event-start-at"
              className={`${formInputClass} aria-invalid:border-[#c84d3c]`}
              aria-invalid={Boolean(dateErrors.startAt)}
              aria-describedby={dateErrors.startAt ? "event-start-at-error" : undefined}
              required
              type="datetime-local"
              min={minimumStartAt}
              value={form.startAt}
              onChange={(input) => setField("startAt")(input.target.value)}
            />
          )}
          {dateErrors.startAt && (
            <span id="event-start-at-error" className={fieldErrorClass}>
              {dateErrors.startAt}
            </span>
          )}
        </label>
        <label className={`${formLabelClass} content-start`}>
          <span>
            Kết thúc
            {editing && <RequiredMark />}
          </span>
          {/* Sự kiện cũ có thể chưa có giờ kết thúc. */}
          {!editing ? (
            <input
              className={formInputClass}
              disabled
              readOnly
              value={endDate ? viewDateTime(endDate) : "Chưa đặt"}
            />
          ) : (
            <input
              id="event-end-at"
              className={`${formInputClass} aria-invalid:border-[#c84d3c]`}
              aria-invalid={Boolean(dateErrors.endAt)}
              aria-describedby={dateErrors.endAt ? "event-end-at-error" : undefined}
              required
              type="datetime-local"
              min={minimumEndAt}
              value={form.endAt}
              onChange={(input) => setField("endAt")(input.target.value)}
            />
          )}
          {dateErrors.endAt && (
            <span id="event-end-at-error" className={fieldErrorClass}>
              {dateErrors.endAt}
            </span>
          )}
        </label>
        <div className={`${formLabelClass} md:col-span-2`}>
          Địa điểm
          {editing ? (
            // Một ô cho cả địa chỉ và ghim: chữ gõ tay được giữ nguyên, chọn gợi ý hoặc bấm bản
            // đồ thì ghim và điền địa chỉ của ghim (giống địa chỉ trong hồ sơ thành viên).
            <span className="font-normal">
              <LocationPicker
                value={form.locationPoint}
                onChange={setField("locationPoint")}
                initialQuery={form.location}
                maxLength={500}
                mapLabel="Bản đồ địa điểm sự kiện"
                placeholder="Nhà thờ họ, địa chỉ… Gõ để tìm trên bản đồ"
                onQueryChange={(text) => setField("location")(text.slice(0, 500))}
                onAddressSuggest={(address) => setField("location")(address.slice(0, 500))}
                presets={locationPresets}
                presetsTitle="Địa điểm của dòng họ"
              />
            </span>
          ) : (
            <>
              <input
                className={formInputClass}
                disabled
                readOnly
                value={form.location}
                placeholder="Chưa có địa điểm"
                aria-label="Địa điểm"
              />
              {form.locationPoint && (
                <span className="grid gap-2.5 font-normal">
                  <LocationMap
                    key={`${form.locationPoint.latitude},${form.locationPoint.longitude}`}
                    point={form.locationPoint}
                    label="Bản đồ địa điểm sự kiện"
                    className="h-56"
                  />
                  <MapLink point={form.locationPoint} directions />
                </span>
              )}
            </>
          )}
        </div>
        <label className={`${formLabelClass} md:col-span-2`}>
          <span className="flex min-h-7 items-center justify-between gap-2">
            Mô tả
            {editing && (
              <AiAssistButton
                field="eventDescription"
                value={form.description}
                onApply={(description) =>
                  setField("description")(description.slice(0, 5000))
                }
                context={{
                  title: form.title,
                  category: categoryLabel[form.category],
                  start: localDateTimeText(form.startAt),
                  end: localDateTimeText(form.endAt),
                  location: form.location,
                }}
                event={{
                  treeId,
                  ...(!isCreating && detail ? { eventId: detail.id } : {}),
                  // Nút AI chỉ có khi đang sửa sự kiện thường.
                  category: form.category as EventCategory,
                  ...(form.startAt ? { startAt: form.startAt } : {}),
                }}
              />
            )}
          </span>
          <textarea
            className={`${formTextareaClass} min-h-36`}
            disabled={!editing}
            maxLength={5000}
            value={form.description}
            onChange={(input) => setField("description")(input.target.value)}
            placeholder={
              editing
                ? "Nội dung, chương trình, lưu ý cho người tham gia…"
                : "Chưa có mô tả."
            }
          />
        </label>
      </form>
    </section>
  );

  /**
   * Ngày sinh, ngày mất: cùng các trường với sự kiện thường nhưng chỉ xem (không có mô tả).
   * Sự kiện cả ngày nên Bắt đầu và Kết thúc đều là ngày sinh (ngày mất); địa điểm là nơi sinh
   * (nơi mất) trong hồ sơ, bản đồ theo vị trí tìm được từ chữ đó.
   */
  const milestoneDay = startDate ? dateFormat.format(startDate) : "";
  const placeLabel = milestone?.kind === "DEATH" ? "nơi mất" : "nơi sinh";
  const placePoint = placeSearch.data?.[0]?.point ?? null;
  const milestoneCard = milestone ? (
    <section className={`${surfaceCardClass} p-5 max-lg:order-2`}>
      <CardHeader Icon={ScrollText} title="Thông tin sự kiện" />
      <div className="grid gap-4 md:grid-cols-2">
        <label className={formLabelClass}>
          Tên sự kiện
          <input className={formInputClass} disabled readOnly value={form.title} />
        </label>
        <div className={formLabelClass}>
          Phân loại
          <Select<string>
            label="Phân loại sự kiện"
            disabled
            value={form.category}
            onChange={() => undefined}
            options={[
              {
                value: form.category,
                label: categoryLabel[form.category],
                icon: timelineIcon[form.category],
              },
            ]}
          />
        </div>
        <label className={formLabelClass}>
          Bắt đầu
          <input className={formInputClass} disabled readOnly value={milestoneDay} />
        </label>
        <label className={formLabelClass}>
          Kết thúc
          <input className={formInputClass} disabled readOnly value={milestoneDay} />
        </label>
        <div className={`${formLabelClass} md:col-span-2`}>
          Địa điểm
          <input
            className={formInputClass}
            disabled
            readOnly
            value={form.location}
            placeholder="Chưa có địa điểm"
            aria-label="Địa điểm"
          />
          {milestonePlace && (
            <span className="grid gap-2.5 font-normal">
              {placePoint ? (
                <>
                  <LocationMap
                    key={`${placePoint.latitude},${placePoint.longitude}`}
                    point={placePoint}
                    label={`Bản đồ ${placeLabel}`}
                    className="h-56"
                  />
                  <MapLink point={placePoint} directions />
                </>
              ) : placeSearch.isLoading ? (
                <span className={hintClass}>Đang tìm vị trí trên bản đồ…</span>
              ) : (
                <span className={hintClass}>
                  Không tìm thấy vị trí trên bản đồ.{" "}
                  <a
                    href={googleMapsSearchUrl(milestonePlace)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-accent-deep no-underline hover:underline"
                  >
                    Tìm trên Google Maps
                  </a>
                </span>
              )}
            </span>
          )}
        </div>
      </div>
    </section>
  ) : null;

  const discussionCard = detail ? (
    <section className={`${surfaceCardClass} p-5 max-lg:order-5`}>
      <CardHeader
        Icon={MessageCircle}
        title="Cảm xúc và bình luận"
        action={
          // Cùng hàng với tiêu đề, bên phải: số cảm xúc (bấm để xem ai) và nút Thích.
          <span className="flex items-center gap-1">
            <ReactionCounts summary={detail.reactions} source={{ treeId, eventId: detail.id }} />
            <ReactionButton
              variant="inline"
              mine={detail.reactions.mine}
              disabled={react.isPending}
              onChange={(type) => react.mutate(type)}
            />
          </span>
        }
      />
      <EventComments treeId={treeId} eventId={detail.id} className="" />
    </section>
  ) : null;

  const guestsCard = detail ? (
    <section className={`${surfaceCardClass} p-5 max-lg:order-3`}>
      <CardHeader
        Icon={Users}
        title={`Người được mời (${detail.guests.length})`}
      />
      {detail.canEdit && (
        <div className="mb-4 grid gap-3">
          <div ref={guestPickerRef} className="relative">
            <Search
              className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
              size={15}
            />
            <input
              className={`${formInputClass} min-h-9 py-1.5 pl-9 text-sm`}
              type="search"
              aria-label="Tìm tên hoặc email trong gia phả"
              aria-expanded={guestPickerOpen}
              aria-controls="event-guest-picker"
              value={memberSearch}
              onFocus={() => setGuestPickerOpen(true)}
              onChange={(input) => {
                setMemberSearch(input.target.value);
                setGuestPickerOpen(true);
              }}
              placeholder="Tìm tên hoặc email…"
            />
            {guestPickerOpen && (
              <div
                id="event-guest-picker"
                className="absolute top-full left-0 z-30 mt-2 flex max-h-96 w-full min-w-0 flex-col rounded-xl border border-border-control bg-white p-2 shadow-[0_12px_32px_rgba(24,51,46,0.16)]"
              >
                <div className="grid min-h-0 gap-1 overflow-y-auto">
                  <StyledCheckbox
                    className="rounded-lg px-2 py-2 text-sm font-bold hover:bg-surface-hover"
                    checked={allAvailableSelected}
                    indeterminate={
                      selectedGuestEmails.some((email) =>
                        availableInviteEmails.includes(email),
                      ) && !allAvailableSelected
                    }
                    disabled={!availableInviteEmails.length}
                    onChange={toggleAllAvailable}
                    label={`Chọn tất cả (${availableInviteEmails.length})`}
                  />
                  {invitationOptions.map((person) => (
                    <div
                      key={person.id}
                      title={person.inviteEmail ? undefined : "Chưa có tài khoản."}
                    >
                      <StyledCheckbox
                        className="rounded-lg px-2 py-2 text-sm hover:bg-surface-hover"
                        checked={
                          person.inviteEmail != null &&
                          selectedGuestEmails.includes(person.inviteEmail)
                        }
                        disabled={!person.inviteEmail}
                        onChange={() => {
                          if (person.inviteEmail) toggleGuest(person.inviteEmail);
                        }}
                        label={
                          <span className="flex min-w-0 items-center gap-2">
                            <Avatar
                              name={person.fullName}
                              src={person.avatarUrl}
                              gender={person.gender}
                              deceased={person.isDeceased}
                              size="sm"
                            />
                            <span className="flex min-w-0 flex-col">
                              <strong className="truncate">{person.name}</strong>
                              <span className="truncate text-xs text-ink-subtle">
                                {person.email ?? "Chưa có tài khoản"}
                              </span>
                            </span>
                          </span>
                        }
                      />
                    </div>
                  ))}
                  {(members.isLoading || persons.isLoading) && (
                    <p className="m-0 px-2 py-3 text-center text-xs text-ink-subtle">
                      Đang tải danh sách thành viên…
                    </p>
                  )}
                  {!members.isLoading &&
                    !persons.isLoading &&
                    !invitationOptions.length && (
                      <p className="m-0 px-2 py-3 text-center text-xs text-ink-subtle">
                        Không có thành viên phù hợp.
                      </p>
                    )}
                </div>
              </div>
            )}
          </div>
          {selectedMembers.length > 0 && (
            <div className="grid gap-2 rounded-xl border border-border-default bg-neutral-25 p-3">
              <p className={subsectionLabelClass}>
                Người sẽ được mời ({selectedMembers.length})
              </p>
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {selectedMembers.map((member) => (
                  <li
                    key={member.userId}
                    className="flex min-w-0 items-center gap-2 rounded-lg bg-white p-2"
                  >
                    <Avatar name={member.name} src={member.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm">{member.name}</strong>
                      <span className="block truncate text-xs text-ink-subtle">
                        {member.email}
                      </span>
                      <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#986c2b]">
                        <Clock3 size={12} /> Chưa gửi lời mời
                      </span>
                    </span>
                    <button
                      type="button"
                      className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-subtle hover:bg-surface-hover hover:text-ink"
                      aria-label={`Bỏ chọn ${member.email}`}
                      title="Bỏ chọn"
                      onClick={() => toggleGuest(member.email)}
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className={`${compactPrimaryButtonClass} w-full`}
                disabled={addGuests.isPending}
                onClick={() => addGuests.mutate(selectedGuestEmails)}
              >
                <Send size={15} />
                {addGuests.isPending
                  ? "Đang gửi lời mời…"
                  : `Gửi lời mời (${selectedMembers.length})`}
              </button>
            </div>
          )}
        </div>
      )}
      {detail.guests.length ? (
        <div className="grid gap-4">
          {guestGroups
            .filter((group) => group.guests.length > 0)
            .map((group) => (
              <section key={group.status} className="grid gap-2">
                <h3 className="m-0">
                  <Badge
                    tone={guestStatusMeta[group.status].tone}
                    icon={guestStatusMeta[group.status].Icon}
                  >
                    {group.label} · {group.guests.length}
                  </Badge>
                </h3>
                <ul className="m-0 grid list-none gap-1.5 p-0">
                  {group.guests.map((guest) => (
                    <li
                      key={guest.id}
                      className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border-l-[3px] bg-neutral-50 p-2"
                      style={{ borderLeftColor: guestStatusMeta[guest.status].color }}
                    >
                      <Avatar name={guest.name ?? guest.email} src={guest.avatarUrl} size="sm" />
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-sm">
                          {guest.name ?? guest.email}
                        </strong>
                        {guest.name && (
                          <span className="block truncate text-xs text-ink-subtle">
                            {guest.email}
                          </span>
                        )}
                      </span>
                      {detail.canEdit && (
                        <span className="ml-auto flex shrink-0 items-center gap-1.5">
                          {guest.status === "PENDING" && (
                            <button
                              type="button"
                              className={smallDangerButtonClass}
                              onClick={() => void confirmGuestRemoval(guest)}
                              aria-label={`Thu hồi lời mời cho ${guest.email}`}
                            >
                              <Undo2 size={13} /> Thu hồi
                            </button>
                          )}
                          {guest.status === "DECLINED" && (
                            <button
                              type="button"
                              className={smallSecondaryButtonClass}
                              onClick={() => void reinviteGuest(guest)}
                              aria-label={`Mời lại ${guest.email}`}
                            >
                              <UserPlus size={13} /> Mời lại
                            </button>
                          )}
                          {guest.status !== "PENDING" && (
                            <button
                              type="button"
                              className={smallDangerButtonClass}
                              onClick={() => void confirmGuestRemoval(guest)}
                              aria-label={`Xóa ${guest.email} khỏi sự kiện`}
                            >
                              <Trash2 size={13} /> Xóa
                            </button>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      ) : (
        <EmptyList Icon={UserPlus}>
          {detail.canEdit
            ? "Chưa mời ai. Tìm tên hoặc email ở trên để gửi lời mời."
            : "Chưa có người nào được mời."}
        </EmptyList>
      )}
    </section>
  ) : (
    <section className={`${surfaceCardClass} p-5 max-lg:order-3`}>
      <CardHeader Icon={Users} title="Người được mời" />
      <p className={hintClass}>Bạn có thể thêm người được mời sau khi tạo sự kiện.</p>
    </section>
  );

  const mediaCard = detail ? (
    <section className={`${surfaceCardClass} p-5 max-lg:order-4`}>
      {detail.canUploadMedia && (
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
          onChange={(input) =>
            input.target.files?.length && upload.mutate(Array.from(input.target.files))
          }
        />
      )}
      <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3">
        {selecting ? (
          <>
            <p className="m-0 text-sm font-bold text-ink">Đã chọn {selectedAssets.length} mục</p>
            <div className="flex flex-wrap gap-2">
              {selectableAssets.length > selectedAssets.length && (
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={removingAssets}
                  onClick={() =>
                    setSelectedIds(new Set(selectableAssets.map((asset) => asset.id)))
                  }
                >
                  <Check size={15} /> Chọn tất cả
                </button>
              )}
              <button
                type="button"
                className={compactDangerButtonClass}
                disabled={removingAssets}
                onClick={() => void removeSelectedAssets()}
              >
                <Trash2 size={15} /> {removingAssets ? "Đang xóa…" : "Xóa"}
              </button>
              <button
                type="button"
                className={compactSecondaryButtonClass}
                disabled={removingAssets}
                onClick={() => setSelectedIds(new Set())}
              >
                <X size={15} /> Bỏ chọn
              </button>
            </div>
          </>
        ) : (
          <CardHeader
            Icon={Images}
            title="Ảnh & tài liệu"
            subtitle={assets.length ? `${assets.length} mục` : undefined}
            className="w-full"
            action={
              detail.canUploadMedia && (
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={upload.isPending}
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={16} />
                  {upload.isPending ? "Đang tải…" : "Tải tư liệu"}
                </button>
              )
            }
          />
        )}
      </div>
      {media.isLoading ? (
        <p className={hintClass}>Đang tải tư liệu…</p>
      ) : media.isError ? (
        <p className="m-0 text-sm text-[#8d3d32]">Không thể tải tư liệu của sự kiện.</p>
      ) : !assets.length ? (
        <EmptyList Icon={Images}>Chưa có tư liệu nào.</EmptyList>
      ) : (
        <div className="grid gap-4">
          {visualAssets.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
              {visualAssets.map((asset) => (
                <AssetTile
                  key={asset.id}
                  asset={asset}
                  showSource={false}
                  selected={selectedIds.has(asset.id)}
                  selecting={selecting}
                  onToggleSelect={asset.canDelete ? () => toggleAsset(asset.id) : undefined}
                  onOpen={() => openAsset(asset)}
                />
              ))}
            </div>
          )}
          {fileAssets.length > 0 && (
            <ul className="m-0 grid list-none gap-2 p-0 md:grid-cols-2">
              {fileAssets.map((asset) => {
                const Icon = documentIcon(asset.format);
                const meta = [asset.format?.toUpperCase(), fileSize(asset.bytes)]
                  .filter(Boolean)
                  .join(" · ");
                const chosen = selectedIds.has(asset.id);
                return (
                  <li
                    key={asset.id}
                    className={`group flex min-w-0 items-center gap-2 rounded-lg border bg-white py-2 pr-3 pl-2 ${chosen ? "border-focus ring-1 ring-focus" : "border-border-default hover:border-accent"}`}
                  >
                    {asset.canDelete ? (
                      <button
                        type="button"
                        onClick={() => toggleAsset(asset.id)}
                        aria-label={chosen ? "Bỏ chọn" : "Chọn"}
                        aria-pressed={chosen}
                        className={`grid size-5 shrink-0 cursor-pointer place-items-center rounded-full border-2 transition-opacity ${chosen ? "border-focus bg-focus text-white" : "border-border-control bg-white text-transparent"} ${selecting || chosen ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
                      >
                        <Check size={12} />
                      </button>
                    ) : (
                      <span className="size-5 shrink-0" />
                    )}
                    <button
                      type="button"
                      title={assetTitle(asset)}
                      onClick={() =>
                        selecting && asset.canDelete ? toggleAsset(asset.id) : openAsset(asset)
                      }
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-[#f7f3ea] text-[#8a5a1c]">
                        <Icon size={20} />
                      </span>
                      <span className="grid min-w-0 flex-1">
                        <span className="truncate text-sm font-semibold text-ink">
                          {assetTitle(asset)}
                        </span>
                        <span className="truncate text-xs text-ink-subtle">
                          {[meta, asset.uploadedBy?.name].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  ) : (
    <section className={`${surfaceCardClass} p-5 max-lg:order-4`}>
      <CardHeader Icon={Images} title="Ảnh & tài liệu" />
      <p className={hintClass}>Bạn có thể tải tư liệu lên sau khi tạo sự kiện.</p>
    </section>
  );

  const invitation = detail?.myInvitationStatus;
  const InvitationIcon = invitation === "PENDING" ? Mail : guestStatusMeta[invitation ?? "PENDING"].Icon;

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <div className="mx-auto w-full">
        <PageBreadcrumbBar
          items={[
            { label: treeName, to: `/trees/${treeId}/overview` },
            { label: "Dòng thời gian", to: `/trees/${treeId}/timeline` },
            { label: isCreating ? "Thêm sự kiện" : detail?.title ?? "Sự kiện" },
          ]}
          headerClassName={pageHeaderClass}
        >
          {canManage && (
            <div className="flex shrink-0 items-center gap-2">
              {editing ? (
                <>
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    disabled={saving}
                    onClick={cancelEditing}
                  >
                    <X size={16} /> Hủy
                  </button>
                  <button
                    type="submit"
                    form="event-details-form"
                    className={compactPrimaryButtonClass}
                    disabled={
                      saving ||
                      !form.title.trim() ||
                      !form.startAt ||
                      !form.endAt ||
                      hasDateError
                    }
                  >
                    {isCreating ? <CalendarPlus size={16} /> : <Check size={16} />}
                    {saving ? "Đang lưu…" : isCreating ? "Tạo sự kiện" : "Lưu"}
                  </button>
                </>
              ) : (
                <>
                  <span
                    title={
                      canEdit ? undefined : "Không thể chỉnh sửa sau khi sự kiện đã bắt đầu"
                    }
                  >
                    <button
                      type="button"
                      className={compactPrimaryButtonClass}
                      disabled={!canEdit}
                      onClick={() => setEditing(true)}
                    >
                      <Edit3 size={16} />
                      <span className="max-sm:sr-only">Chỉnh sửa</span>
                    </button>
                  </span>
                  <button
                    type="button"
                    className={compactDangerButtonClass}
                    onClick={() => void removeEvent()}
                  >
                    <Trash2 size={16} />
                    <span className="max-sm:sr-only">Xóa</span>
                  </button>
                </>
              )}
            </div>
          )}
        </PageBreadcrumbBar>
        <PageHeading
          title={isCreating ? "Thêm sự kiện" : "Chi tiết sự kiện"}
          className="mb-5"
        />
        {invitation && (
          <section
            className={`mt-0 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm ${invitationToneClass[invitation]}`}
            aria-label="Lời mời tham gia"
          >
            <p className="m-0 flex min-w-0 items-center gap-2.5 font-semibold">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/75">
                <InvitationIcon size={17} />
              </span>
              {invitation === "ACCEPTED"
                ? "Bạn đã chấp nhận tham gia sự kiện này."
                : invitation === "DECLINED"
                  ? "Bạn đã từ chối tham gia sự kiện này."
                  : canRespondToInvitation
                    ? "Bạn được mời tham gia sự kiện này."
                    : "Bạn chưa trả lời lời mời. Sự kiện đã bắt đầu nên không thể trả lời nữa."}
            </p>
            {invitation === "PENDING" && canRespondToInvitation && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${compactSecondaryButtonClass} bg-white`}
                  disabled={declineInvitation.isPending}
                  onClick={() => declineInvitation.mutate()}
                >
                  <X size={16} />
                  {declineInvitation.isPending ? "Đang từ chối…" : "Từ chối"}
                </button>
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={acceptInvitation.isPending}
                  onClick={() => acceptInvitation.mutate()}
                >
                  <Check size={16} />
                  {acceptInvitation.isPending ? "Đang xác nhận…" : "Chấp nhận"}
                </button>
              </div>
            )}
          </section>
        )}
        {/* Hai cột như trang hồ sơ: cột trái ảnh và khách mời, cột phải thông tin và tư liệu.
            Màn hình hẹp xếp một cột theo thứ tự: ảnh, thông tin, khách mời, tư liệu. */}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,0.95fr)_minmax(0,1.65fr)]">
          <div className="grid min-w-0 grid-cols-1 content-start gap-5 max-lg:contents">
            {heroCard}
            {/* Ngày sinh, ngày mất không có khách mời. */}
            {!milestone && guestsCard}
            {discussionCard}
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-5 max-lg:contents">
            {milestone ? milestoneCard : infoCard}
            {mediaCard}
          </div>
        </div>
      </div>
      {previewIndex !== null && viewerAssets[previewIndex] && (
        <AssetViewer
          assets={viewerAssets}
          index={previewIndex}
          onIndexChange={setPreviewIndex}
          onClose={() => setPreviewIndex(null)}
          place={{ treeId }}
          treeId={treeId}
          allowEdit={false}
          onChanged={() => void refreshMedia()}
          onDeleted={() => {
            void Promise.all([refresh(), refreshMedia()]);
            setPreviewIndex((current) =>
              current === null || viewerAssets.length <= 1
                ? null
                : Math.min(current, viewerAssets.length - 2),
            );
          }}
        />
      )}
    </main>
  );
}
