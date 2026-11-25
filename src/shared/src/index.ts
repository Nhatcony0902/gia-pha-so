export interface HealthResponse {
  status: "ok" | "degraded";
  service: "family-tree-api";
  timestamp: string;
  authenticated: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  hasPassword: boolean;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface MeResponse extends AuthUser {
  memberships: unknown[];
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Array<{ field: string; message: string }>;
  };
}

export type Gender = "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
export type DatePrecision = "YEAR" | "MONTH" | "DAY";
export type ParentKind = "BIOLOGICAL" | "ADOPTIVE";
export type MarriageStatus = "MARRIED" | "DIVORCED" | "SEPARATED" | "WIDOWED";
export type PrimitiveRelationshipType = "PARENT_CHILD" | "SPOUSE";
export type TreeRole = "ADMIN" | "EDITOR" | "VIEWER";

export interface FamilyTreeSummary {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  originPlace: string | null;
  personCount: number;
  updatedAt: string;
  myRole: TreeRole;
}

export interface FamilyTreeListResponse {
  createdByMe: FamilyTreeSummary[];
  sharedWithMe: FamilyTreeSummary[];
}

export interface FamilyTreeInput {
  name: string;
  description?: string | null;
  coverUrl?: string | null;
  originPlace?: string | null;
}

export type FamilyTreeUpdateInput = Partial<FamilyTreeInput>;

export interface PersonNode {
  id: string;
  fullName: string;
  preferredName: string | null;
  gender: Gender;
  avatarUrl: string | null;
  birthDate: string | null;
  birthDatePrecision: DatePrecision | null;
  deathDate: string | null;
  deathDatePrecision: DatePrecision | null;
  isDeceased: boolean;
}

export interface PrimitiveRelationship {
  id: string;
  type: PrimitiveRelationshipType;
  fromPersonId: string;
  toPersonId: string;
  parentKind: ParentKind | null;
  birthOrder: number | null;
  marriageStatus: MarriageStatus | null;
  marriageOrder: number | null;
  startedAt: string | null;
  startedAtPrecision: DatePrecision | null;
  endedAt: string | null;
  endedAtPrecision: DatePrecision | null;
}

export interface RelationshipInput {
  type: PrimitiveRelationshipType;
  fromPersonId: string;
  toPersonId: string;
  parentKind?: ParentKind | null;
  birthOrder?: number | null;
  marriageStatus?: MarriageStatus | null;
  marriageOrder?: number | null;
  startedAt?: string | null;
  startedAtPrecision?: DatePrecision | null;
  endedAt?: string | null;
  endedAtPrecision?: DatePrecision | null;
}

export type RelationshipUpdateInput = Partial<RelationshipInput>;

export interface FamilyTreeGraph {
  tree: FamilyTreeSummary;
  nodes: PersonNode[];
  edges: PrimitiveRelationship[];
}

export interface RelatedPerson {
  id: string;
  fullName: string;
  preferredName: string | null;
  gender: Gender;
  avatarUrl: string | null;
  isDeceased: boolean;
  birthDate: string | null;
  birthDatePrecision: DatePrecision | null;
}

export interface PersonParent {
  person: RelatedPerson;
  parentKind: ParentKind;
}

export interface PartnerFamily {
  partner: RelatedPerson | null;
  relationshipStatus: MarriageStatus | "CO_PARENT" | null;
  children: RelatedPerson[];
}

export interface PersonTreeRelative {
  relationshipId: string;
  role: "PARENT" | "CHILD" | "SPOUSE";
  label: string;
  person: RelatedPerson;
}

export interface PersonVisibleTree extends FamilyTreeSummary {
  relatives: PersonTreeRelative[];
}

export interface PersonSidebarDetail extends PersonNode {
  aliases: string[];
  birthPlace: string | null;
  deathPlace: string | null;
  hometown: string | null;
  currentResidence: string | null;
  nationality: string | null;
  ethnicity: string | null;
  religion: string | null;
  occupation: string | null;
  title: string | null;
  maidenName: string | null;
  education: string | null;
  employer: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  bloodType: string | null;
  identificationCode: string | null;
  socialLinks: Record<string, string> | null;
  biography: string | null;
  notes: string | null;
  burialPlace: string | null;
  /** Ngày giỗ âm lịch nhập tay. Trống thì cuốn gia phả tự đổi từ ngày mất. */
  deathLunarDay: number | null;
  deathLunarMonth: number | null;
  deathLunarLeap: boolean;
  images: PersonImage[];
  visibleTrees: PersonVisibleTree[];
  parents: PersonParent[];
  partnerFamilies: PartnerFamily[];
}

export interface PersonImage {
  id: string;
  url: string;
  publicId: string;
  caption: string | null;
  takenAt: string | null;
  width: number | null;
  height: number | null;
  format: string | null;
  bytes: number | null;
  sortOrder: number;
}

export interface PersonListItem {
  id: string;
  fullName: string;
  preferredName: string | null;
  gender: Gender;
  avatarUrl: string | null;
  birthDate: string | null;
  birthPlace: string | null;
  deathDate: string | null;
  deathPlace: string | null;
  isDeceased: boolean;
  hometown: string | null;
  currentResidence: string | null;
  nationality: string | null;
  ethnicity: string | null;
  religion: string | null;
  occupation: string | null;
  phone: string | null;
  email: string | null;
}

export interface PersonListResponse {
  tree: FamilyTreeSummary;
  persons: PersonListItem[];
}

export interface PersonLinkCandidate extends PersonListItem {
  sourceTrees: Array<Pick<FamilyTreeSummary, "id" | "name">>;
}

export interface PersonLinkCandidatesResponse {
  persons: PersonLinkCandidate[];
}

export type PersonUpdateInput = Partial<{
  fullName: string;
  preferredName: string | null;
  aliases: string[];
  gender: Gender;
  birthDate: string | null;
  birthDatePrecision: DatePrecision | null;
  birthPlace: string | null;
  deathDate: string | null;
  deathDatePrecision: DatePrecision | null;
  deathPlace: string | null;
  isDeceased: boolean;
  hometown: string | null;
  currentResidence: string | null;
  nationality: string | null;
  ethnicity: string | null;
  religion: string | null;
  occupation: string | null;
  title: string | null;
  maidenName: string | null;
  education: string | null;
  employer: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  bloodType: string | null;
  identificationCode: string | null;
  socialLinks: Record<string, string> | null;
  biography: string | null;
  notes: string | null;
  burialPlace: string | null;
  deathLunarDay: number | null;
  deathLunarMonth: number | null;
  deathLunarLeap: boolean;
  avatarUrl: string | null;
  avatarPublicId: string | null;
}>;

export type PersonCreateInput = PersonUpdateInput & { fullName: string };

export interface CloudinarySignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
}

export type EventCategory =
  | "DEATH_ANNIVERSARY"
  | "REUNION"
  | "CEREMONY"
  | "WEDDING"
  | "BIRTHDAY"
  | "MEETING"
  | "OTHER";

export type TimelineEntryKind = "EVENT" | "BIRTH" | "DEATH";

export interface TimelineEntry {
  id: string;
  kind: TimelineEntryKind;
  category: EventCategory | "BIRTH" | "DEATH";
  title: string;
  description: string | null;
  location: string | null;
  imageUrl: string | null;
  startAt: string;
  endAt: string | null;
  eventId: string | null;
  personId: string | null;
}

export interface TimelineResponse {
  tree: FamilyTreeSummary;
  entries: TimelineEntry[];
  canManage: boolean;
}

export interface FamilyEventInput {
  title: string;
  category: EventCategory;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt?: string | null;
}

export type FamilyEventUpdateInput = Partial<FamilyEventInput>;

export interface EventGuest {
  id: string;
  email: string;
  userId: string | null;
  name: string | null;
  avatarUrl: string | null;
  invitedAt: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED";
  acceptedAt: string | null;
  declinedAt: string | null;
}

export interface EventMedia {
  id: string;
  url: string;
  publicId: string;
  type: "IMAGE" | "DOCUMENT";
  originalName: string;
  mimeType: string | null;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export interface FamilyEventDetail {
  id: string;
  treeId: string;
  treeName: string;
  title: string;
  category: EventCategory;
  description: string | null;
  location: string | null;
  coverUrl: string | null;
  startAt: string;
  endAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string; email: string };
  guests: EventGuest[];
  media: EventMedia[];
  canManage: boolean;
  canEdit: boolean;
  canUploadMedia: boolean;
  myInvitationStatus: "PENDING" | "ACCEPTED" | "DECLINED" | null;
}

export interface AddEventGuestsInput {
  emails: string[];
}

export interface AddEventMediaInput {
  url: string;
  publicId: string;
  type: "IMAGE" | "DOCUMENT";
  originalName: string;
  mimeType?: string | null;
  format?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface EventCoverInput {
  url: string;
  publicId: string;
}

export interface AppNotification {
  id: string;
  type: string;
  sourceType: string;
  sourceName: string;
  title: string;
  message: string;
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  notifications: AppNotification[];
  unreadCount: number;
}

export interface LinkedPerson {
  id: string;
  fullName: string;
}

export interface TreeMember {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: TreeRole;
  joinedAt: string;
  person: LinkedPerson | null;
}

export interface TreeMemberListResponse {
  members: TreeMember[];
}

export type InvitationStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "EXHAUSTED";

export interface TreeInvitation {
  id: string;
  role: TreeRole;
  status: InvitationStatus;
  maxUses: number | null;
  useCount: number;
  expiresAt: string;
  createdAt: string;
  createdBy: { id: string; name: string };
  /** Có email: lời mời đích danh, dùng một lần. Không có: link chung. */
  email: string | null;
  person: LinkedPerson | null;
}

export interface CreatedTreeInvitation extends TreeInvitation {
  /** Link chung: token trả về đúng một lần, lúc tạo. Lời mời email: null, link chỉ nằm trong email. */
  token: string | null;
}

export interface TreeInvitationListResponse {
  invitations: TreeInvitation[];
}

export interface TreeInvitationInput {
  expiresInDays?: number;
  maxUses?: number | null;
  /** Có thì gửi lời mời đích danh qua email (bỏ qua maxUses). */
  email?: string;
  personId?: string | null;
}

export interface InvitationPreview {
  tree: {
    name: string;
    coverUrl: string | null;
    originPlace: string | null;
    personCount: number;
  };
  role: TreeRole;
  invitedBy: { name: string };
  status: InvitationStatus;
  expiresAt: string;
  /** Email đã che bớt (vd: ng***@gmail.com) nếu là lời mời đích danh. */
  emailHint: string | null;
  person: { fullName: string } | null;
}

export interface AcceptInvitationResponse {
  treeId: string;
  role: TreeRole;
  alreadyMember: boolean;
}

// ── Trang tổng quan gia phả ────────────────────────────────────────────────

/** Thông tin chung của dòng họ. Cuốn gia phả PDF lấy nội dung từ đây. */
export interface TreeProfile {
  id: string;
  name: string;
  /** Giới thiệu chung, in thành lời giới thiệu của cuốn gia phả. */
  description: string | null;
  originPlace: string | null;
  originStory: string | null;
  clanRules: string | null;
  coverUrl: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { name: string };
}

export interface TreeStats {
  personCount: number;
  maleCount: number;
  femaleCount: number;
  /** Chưa rõ hoặc giới tính khác. */
  otherGenderCount: number;
  livingCount: number;
  deceasedCount: number;
  coupleCount: number;
  /** Số tài khoản được xem gia phả này. */
  accountCount: number;
  generations: Array<{ generation: number; count: number }>;
  /** Tuổi thọ trung bình (năm) của người đã mất có đủ năm sinh và năm mất. */
  averageLifespan: { years: number; basedOn: number } | null;
}

export interface UpcomingAnniversary {
  personId: string;
  name: string;
  lunarDay: number;
  lunarMonth: number;
  /** Ngày dương lịch của lần giỗ sắp tới (YYYY-MM-DD). */
  date: string;
  daysLeft: number;
}

export interface UpcomingEvent {
  id: string;
  title: string;
  category: EventCategory;
  startAt: string;
  location: string | null;
}

/** `GET /trees/{treeId}/overview`. */
export interface TreeOverview {
  profile: TreeProfile;
  myRole: TreeRole;
  stats: TreeStats;
  /** Tổ tiên đời đầu của dòng họ. */
  founder: { personId: string; name: string } | null;
  /** Ngày giỗ trong 60 ngày tới. */
  upcomingAnniversaries: UpcomingAnniversary[];
  upcomingEvents: UpcomingEvent[];
  latestBook: { id: string; name: string; createdAt: string } | null;
}

export interface TreeProfileUpdateInput {
  name?: string;
  description?: string | null;
  originPlace?: string | null;
  originStory?: string | null;
  clanRules?: string | null;
  coverUrl?: string | null;
  coverPublicId?: string | null;
}

// ── Xuất cuốn gia phả PDF ──────────────────────────────────────────────────

export type BookSection =
  "intro" | "charts" | "entries" | "deaths" | "rules" | "index";

export type BookPaperSize = "A4" | "A3";

/** Một bản cuốn gia phả PDF đã tạo, lưu trên Cloudinary. */
export interface BookFile {
  id: string;
  name: string;
  createdAt: string;
  createdBy: { name: string } | null;
  bytes: number;
  pageCount: number;
  paperSize: BookPaperSize;
  maxGenerations: number;
  sections: BookSection[];
  includePhotos: boolean;
}

/** `GET /trees/{treeId}/book`: dữ liệu cho màn hình xuất gia phả. */
export interface BookOverview {
  treeName: string;
  canManage: boolean;
  /** Tổ tiên đời đầu, người bắt đầu cuốn gia phả. */
  defaultRoot: { personId: string; name: string } | null;
  /** Các phần có dữ liệu để in. */
  availableSections: BookSection[];
  files: BookFile[];
  limits: {
    maxPersons: number;
    maxPhotos: number;
    minGenerations: number;
    maxGenerations: number;
    nameMaxLength: number;
  };
}

/** Body của `POST /trees/{treeId}/book/files`: tạo một bản cuốn gia phả. */
export interface BookFileInput {
  name: string;
  paperSize: BookPaperSize;
  /** Số đời nhiều nhất trong một sơ đồ, tối thiểu 2. */
  maxGenerations: number;
  includePhotos: boolean;
  /** Các phần cần in, theo đúng thứ tự in. */
  sections: BookSection[];
}
// ── Chatbot gia phả (LMS-016) ──────────────────────────────────────────────

export interface ChatHistoryTurn {
  role: "user" | "assistant";
  text: string;
}

export type ChatImageMimeType = "image/jpeg" | "image/png" | "image/webp";

/** Ảnh gửi kèm câu hỏi (LMS-019). Không lưu trên server, chỉ gửi cho model rồi bỏ. */
export interface ChatImage {
  mimeType: ChatImageMimeType;
  /** Nội dung ảnh dạng base64 (không có tiền tố `data:`). */
  data: string;
}

/** Body của `POST /trees/{treeId}/chat`. Phản hồi là luồng SSE gồm các `ChatStreamEvent`. */
export interface ChatRequest {
  question: string;
  /** Vài lượt hỏi đáp gần nhất để hiểu câu hỏi nối tiếp ("còn bà nội?"). */
  history?: ChatHistoryTurn[];
  /** Tối đa 1 ảnh mỗi câu hỏi. Lịch sử chỉ gửi chữ, không gửi lại ảnh. */
  image?: ChatImage;
}

export interface ChatPersonRef {
  personId: string;
  name: string;
  /** Đường dẫn trang hồ sơ, ví dụ `/trees/{treeId}/persons/{personId}`. */
  link: string;
}

export type ChatStreamEvent =
  /** Chatbot đang gọi một tool, `label` để hiện trạng thái ("Đang xác định quan hệ…"). */
  | { type: "tool"; name: string; label: string }
  /** Một đoạn chữ của câu trả lời (markdown, link hồ sơ dạng `[Tên](/trees/…)`). */
  | { type: "delta"; text: string }
  /** Bỏ phần chữ đã stream của vòng này: chatbot quyết định tra cứu thêm. */
  | { type: "discard" }
  /** Kết thúc. `answer` là bản cuối đã kiểm tra link, thay cho phần đã stream. */
  | {
      type: "done";
      answer: string;
      persons: ChatPersonRef[];
      usage: { rounds: number; inputTokens: number; outputTokens: number };
    }
  | { type: "error"; code: string; message: string };

export interface ChatContextResponse {
  treeName: string;
  /** Máy chủ đã cấu hình LLM chưa. */
  available: boolean;
  /** Hồ sơ gắn với tài khoản trong gia phả này ("tôi"), null nếu chưa gắn. */
  me: { personId: string; name: string } | null;
  suggestions: string[];
  limits: {
    questionMaxLength: number;
    dailyQuestions: number;
    remainingToday: number;
    /** Dung lượng tối đa của ảnh gửi kèm (byte, sau khi giải mã base64). */
    imageMaxBytes: number;
    dailyImages: number;
    remainingImagesToday: number;
  };
}
