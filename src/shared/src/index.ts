import type { KinshipOverrides, KinshipPresetId } from "./kinship/catalog.js";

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
/**
 * Quan hệ của tài khoản với gia phả. OWNER là người tạo, duy nhất, có mọi quyền.
 * MEMBER đã map với một người trong cây. GUEST được mời nhưng chưa map.
 * Quyền ghi của MEMBER và GUEST là các nhánh được giao quản lý: người gốc, con cháu và
 * vợ/chồng của họ (cấu trúc cây và hồ sơ chưa liên kết tài khoản).
 */
export type TreeRole = "OWNER" | "MEMBER" | "GUEST";
export type TreeVisibility = "PRIVATE" | "PUBLIC";
export type GrantSource = "ASSIGNED" | "MAPPED_DEFAULT";

/** Các trường hồ sơ có thể ẩn. Họ tên, giới tính, ảnh đại diện và quan hệ không ẩn được. */
export type HideablePersonField =
  | "preferredName"
  | "aliases"
  | "title"
  | "maidenName"
  | "birthDate"
  | "birthPlace"
  | "deathDate"
  | "deathPlace"
  | "burialPlace"
  | "deathLunar"
  | "hometown"
  | "currentResidence"
  | "address"
  | "nationality"
  | "ethnicity"
  | "religion"
  | "occupation"
  | "employer"
  | "education"
  | "phone"
  | "email"
  | "socialLinks"
  | "bloodType"
  | "identificationCode"
  | "biography"
  | "notes";

export interface FamilyTreeSummary {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  originPlace: string | null;
  personCount: number;
  updatedAt: string;
  myRole: TreeRole;
  visibility: TreeVisibility;
  /** Hồ sơ của chính tài khoản trong gia phả này. */
  myPersonId: string | null;
  canCreateEvent: boolean;
  /** OWNER, hoặc tài khoản còn quyền tải tư liệu thẳng vào kho lưu trữ. */
  canContributeArchive: boolean;
  /** OWNER, hoặc đang quản lý ít nhất một nhánh (giao tiếp được nhánh con). */
  canDelegate: boolean;
}

/** Quyền của người đang xem trên từng người trong cây, server tính sẵn. */
export interface TreePermissions {
  isOwner: boolean;
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  /** Thêm người không kèm quan hệ, sửa thông tin gia phả, mời người xem, phân quyền mọi nhánh. */
  canManageTree: boolean;
  /** Người nằm trong nhánh được giao (gồm vợ/chồng): sửa quan hệ vợ chồng của họ. */
  structurePersonIds: string[];
  /** Thêm được người mới làm con hoặc vợ/chồng của những người này. */
  addRelativePersonIds: string[];
  /** Người con mà quan hệ cha/mẹ của họ sửa được. */
  parentEditablePersonIds: string[];
  /** Người xóa được khỏi gia phả. */
  deletablePersonIds: string[];
  /** Người sửa được hồ sơ (và thấy trường ẩn). */
  profileEditablePersonIds: string[];
  /** Người chưa map mà người xem map được với một tài khoản. */
  mappablePersonIds: string[];
  /** Người đã map với một tài khoản (ở bất kỳ gia phả nào): chỉ chính người đó sửa hồ sơ. */
  mappedPersonIds: string[];
  /** Người đã map ngay trong gia phả này. */
  mappedHerePersonIds: string[];
  /** Người gốc của các nhánh người xem giao được cho tài khoản khác. */
  delegablePersonIds: string[];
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
  /** Mã số cố định trong gia phả đang xem. */
  code: number;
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
  permissions: TreePermissions;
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
  /** Nhãn theo từ chuẩn. Giao diện tự ghép lại từ role, parentKind, marriageStatus theo bộ xưng hô của người xem. */
  label: string;
  parentKind: ParentKind | null;
  marriageStatus: MarriageStatus | null;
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
  /**
   * Ảnh, file, liên kết trong hồ sơ. Người chưa map: tư liệu của hồ sơ. Người đã map ở gia phả
   * này: tư liệu trên trang cá nhân của tài khoản đó. Mục đang ẩn chỉ người sửa được hồ sơ thấy.
   */
  assets: ArchiveAsset[];
  visibleTrees: PersonVisibleTree[];
  parents: PersonParent[];
  partnerFamilies: PartnerFamily[];
  /** Đã map với một tài khoản. Khi đó chỉ chính tài khoản đó sửa được hồ sơ. */
  isMapped: boolean;
  mappedToMe: boolean;
  canEditProfile: boolean;
  canDelete: boolean;
  /** Thêm con, vợ/chồng cho người này. */
  canAddRelatives: boolean;
  /** Người này chưa map và người xem có quyền gửi lời mời map. */
  canInvite: boolean;
  /** Các trường đang ẩn. Chỉ trả cho người sửa được hồ sơ, người khác nhận null. */
  hiddenFields: HideablePersonField[] | null;
  /** Hồ sơ còn ở gia phả khác: sửa ở đây thì gia phả kia cũng đổi theo. */
  otherTreeCount: number;
}

export interface PersonListItem {
  id: string;
  /** Mã số cố định trong gia phả đang xem. */
  code: number;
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
  birthDatePrecision: DatePrecision | null;
  deathDatePrecision: DatePrecision | null;
  aliases: string[];
  title: string | null;
  maidenName: string | null;
  education: string | null;
  employer: string | null;
  address: string | null;
  bloodType: string | null;
  burialPlace: string | null;
  deathLunarDay: number | null;
  deathLunarMonth: number | null;
  deathLunarLeap: boolean;
}

export interface PersonListResponse {
  tree: FamilyTreeSummary;
  persons: PersonListItem[];
}

export interface PersonLinkCandidate extends Omit<PersonListItem, "code"> {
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
  /** Chỉ người sửa được hồ sơ gửi được. */
  hiddenFields: HideablePersonField[];
}>;

/**
 * Quan hệ tạo cùng người mới, trong một giao dịch. Người không phải OWNER bắt buộc phải có,
 * để người mới nằm trong nhánh họ quản lý.
 */
export interface PersonCreateRelation {
  /** CHILD: người mới là con của anchor. SPOUSE: vợ/chồng. PARENT: bố/mẹ. */
  kind: "CHILD" | "SPOUSE" | "PARENT";
  anchorPersonId: string;
  /** Khi thêm con: bố/mẹ còn lại (thường là vợ/chồng của anchor). */
  otherParentId?: string | null;
  parentKind?: ParentKind | null;
  birthOrder?: number | null;
  marriageStatus?: MarriageStatus | null;
  marriageOrder?: number | null;
}

export type PersonCreateInput = PersonUpdateInput & {
  fullName: string;
  relation?: PersonCreateRelation | null;
};

export interface PersonVisibilityInput {
  hiddenFields: HideablePersonField[];
}

/** Ảnh hưởng của việc xóa một người hoặc một quan hệ. */
export interface DeletionImpact {
  /**
   * Người không còn nối với phần còn lại của cây sau khi xóa. Chọn "keep" thì họ ở lại
   * thành một nhánh riêng, chọn "cascade" thì bị xóa cùng.
   */
  disconnected: LinkedPerson[];
  /** Trong số đó, người đã liên kết tài khoản: không xóa cùng được. */
  mappedDisconnected: LinkedPerson[];
  /** Những người bạn sẽ không còn quản lý được nếu giữ lại (không còn thuộc nhánh của bạn). */
  lostAccess: LinkedPerson[];
}

export type DeletionMode = "keep" | "cascade";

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
  /** OWNER hoặc tài khoản được OWNER cấp quyền tạo sự kiện. */
  canCreateEvent: boolean;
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
  /** Người tạo sự kiện hoặc OWNER. */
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
  /** Mã số trong gia phả, null nếu người này không còn trong gia phả. */
  code: number | null;
}

/** Quyền quản lý nhánh của `person`: người đó, con cháu và vợ/chồng của họ. */
export interface TreeGrant {
  id: string;
  person: LinkedPerson;
  source: GrantSource;
  grantedBy: { id: string; name: string } | null;
  createdAt: string;
  /** Người xem thu hồi được quyền này (OWNER, hoặc chính người đã cấp). */
  canRevoke: boolean;
}

export interface TreeMember {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: TreeRole;
  joinedAt: string;
  person: LinkedPerson | null;
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  /**
   * OWNER: mọi quyền. Người quản lý nhánh: chỉ các quyền nằm trong nhánh của mình.
   * Người khác (chỉ cần danh sách để mời khách sự kiện): rỗng.
   */
  grants: TreeGrant[];
}

export interface TreeMemberListResponse {
  members: TreeMember[];
}

/** Dữ liệu cho người quản lý nhánh (không phải OWNER) giao tiếp nhánh con. */
export interface DelegationResponse {
  /** Các nhánh người xem đang quản lý. */
  myBranches: LinkedPerson[];
  /**
   * Tài khoản giao quyền được: người đã liên kết với ai đó trong nhánh, người đã nhận lời mời
   * của mình, và người mình đã cấp quyền. Chỉ thấy các quyền nằm trong nhánh của mình.
   */
  members: TreeMember[];
}

export type InvitationStatus =
  "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "EXPIRED";

export interface TreeInvitation {
  id: string;
  status: InvitationStatus;
  email: string;
  /** Map tài khoản người nhận vào người này khi chấp nhận. */
  person: LinkedPerson | null;
  /** Nhánh giao quản lý khi chấp nhận. */
  branchGrants: LinkedPerson[];
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  expiresAt: string;
  createdAt: string;
  lastSentAt: string;
  respondedAt: string | null;
  createdBy: { id: string; name: string };
}

export interface TreeInvitationListResponse {
  invitations: TreeInvitation[];
}

export interface TreeInvitationInput {
  email: string;
  /** Có: map tài khoản người nhận vào người này (OWNER hoặc người quản lý nhánh phủ người này). */
  personId?: string | null;
  expiresInDays?: number;
  /** Nhánh giao kèm, phải nằm trong phạm vi của người mời. */
  branchGrantIds?: string[];
  /** Chỉ OWNER. */
  canCreateEvent?: boolean;
  /** Mặc định có. Chỉ OWNER tắt được. */
  canContributeArchive?: boolean;
}

/** Lời mời gửi tới tài khoản đang đăng nhập. */
export interface MyInvitation {
  id: string;
  status: InvitationStatus;
  tree: {
    id: string;
    name: string;
    coverUrl: string | null;
    originPlace: string | null;
    personCount: number;
  };
  invitedBy: { name: string };
  person: LinkedPerson | null;
  branchGrants: LinkedPerson[];
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  expiresAt: string;
  createdAt: string;
  /** Tài khoản đã ở trong gia phả. */
  alreadyMember: boolean;
  /**
   * Lời mời liên kết hồ sơ: nhãn các trường của hồ sơ trong gia phả sẽ bị thay bằng giá trị
   * trên trang cá nhân của bạn khi chấp nhận. Rỗng nếu không có gì bị ghi đè.
   */
  profileOverwrites: string[];
}

export interface MyInvitationListResponse {
  invitations: MyInvitation[];
}

export interface AcceptInvitationResponse {
  treeId: string;
  role: TreeRole;
  alreadyMember: boolean;
}

export interface GrantInput {
  /** Người gốc của nhánh giao quản lý. */
  personId: string;
}

export interface MemberPermissionsInput {
  canCreateEvent?: boolean;
  canContributeArchive?: boolean;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: { id: string; name: string } | null;
  targetUser: { id: string; name: string } | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogResponse {
  entries: AuditLogEntry[];
}

// ── Trang cá nhân ──────────────────────────────────────────────────────────

export interface ProfileTree {
  tree: FamilyTreeSummary;
  person: LinkedPerson | null;
}

export interface ProfileLinkedPerson {
  person: PersonSidebarDetail;
  treeIds: string[];
}

export interface MyProfileResponse {
  user: AuthUser;
  trees: ProfileTree[];
  /** Các hồ sơ đã map với tài khoản, gộp theo người (một người có thể ở nhiều gia phả). */
  persons: ProfileLinkedPerson[];
  pendingInvitations: number;
  /** Hồ sơ cá nhân của tài khoản, có cả khi chưa liên kết hồ sơ nào. */
  details: UserProfileDetail;
}

/** Các trường hồ sơ dùng chung cho Person và trang cá nhân. */
export interface PersonProfileFields {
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
}

/**
 * `GET /me/profile` → `details`. Đã liên kết hồ sơ thì sửa ở đây ghi luôn vào các hồ sơ đó.
 * Gỡ liên kết thì bản này vẫn còn.
 */
export interface UserProfileDetail extends PersonProfileFields {
  avatarPublicId: string | null;
  hiddenFields: HideablePersonField[];
  /** Người dùng đã lưu hồ sơ ít nhất một lần (hoặc đã liên kết). Chưa thì là bản gợi ý. */
  saved: boolean;
}

export interface MyAccountUpdateInput {
  name?: string;
  avatarUrl?: string | null;
}

// ── Xem công khai ──────────────────────────────────────────────────────────

export interface PublicTreeGraph {
  tree: {
    id: string;
    name: string;
    description: string | null;
    coverUrl: string | null;
    originPlace: string | null;
    personCount: number;
  };
  nodes: PersonNode[];
  edges: PrimitiveRelationship[];
}

export interface PublicPersonDetail {
  id: string;
  code: number;
  fullName: string;
  gender: Gender;
  avatarUrl: string | null;
  isDeceased: boolean;
  fields: Partial<Record<HideablePersonField, unknown>>;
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
  generations: Array<{
    generation: number;
    count: number;
    maleCount: number;
    femaleCount: number;
    /** Chưa rõ hoặc giới tính khác. */
    otherGenderCount: number;
    livingCount: number;
  }>;
  /** Số người theo thập niên sinh (1950 là 1950–1959), chỉ tính người có năm sinh. */
  birthDecades: Array<{ decade: number; count: number }>;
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

/** Bộ xưng hô tự tạo của tài khoản. `overrides` chỉ chứa các từ khác chuẩn (miền Bắc). */
export interface KinshipRuleView {
  id: string;
  name: string;
  overrides: KinshipOverrides;
  createdAt: string;
  updatedAt: string;
}

export type KinshipChoice =
  | { type: "preset"; id: KinshipPresetId }
  | { type: "rule"; id: string };

export interface KinshipSettingsResponse {
  rules: KinshipRuleView[];
  active: KinshipChoice;
  /** Bảng từ của bộ đang dùng (preset hoặc rule), đã sẵn để tra. */
  overrides: KinshipOverrides;
  /** Số bộ tự tạo tối đa. */
  maxRules: number;
}

export interface KinshipRuleInput {
  name: string;
  overrides: KinshipOverrides;
}

export type KinshipRuleUpdateInput = Partial<KinshipRuleInput>;

// ── Kho lưu trữ ────────────────────────────────────────────────────────────

export type AssetKind = "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK";

/** ARCHIVE: tải thẳng vào kho. EVENT: tư liệu sự kiện. PROFILE: hồ sơ người, trang cá nhân. */
export type AssetSource = "ARCHIVE" | "EVENT" | "PROFILE";

export interface ArchiveAsset {
  id: string;
  kind: AssetKind;
  source: AssetSource;
  title: string | null;
  description: string | null;
  /** Null với file riêng tư: tải qua `contentPath`. */
  url: string | null;
  /** Ảnh thu nhỏ (ảnh, video, ảnh xem trước của liên kết). */
  thumbnailUrl: string | null;
  /** Đường dẫn API tải nội dung file riêng tư, đã kiểm tra quyền. */
  contentPath: string | null;
  mimeType: string | null;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  takenAt: string | null;
  /** Ngày dùng để sắp xếp: ngày của tư liệu, không có thì ngày tải lên. */
  date: string;
  createdAt: string;
  /** Chỉ có ý nghĩa với PROFILE: ẩn thì chỉ chủ hồ sơ thấy. */
  isVisible: boolean;
  link: { host: string; siteName: string | null; imageUrl: string | null } | null;
  uploadedBy: { id: string; name: string } | null;
  /** Sự kiện chứa tư liệu (EVENT). */
  event: { id: string; title: string } | null;
  /** Hồ sơ chứa tư liệu (PROFILE) trong gia phả đang xem. */
  person: LinkedPerson | null;
  /** Người được gắn (tư liệu của kho). */
  people: LinkedPerson[];
  /** Sự kiện được gắn (tư liệu của kho). */
  events: Array<{ id: string; title: string }>;
  albumIds: string[];
  /** Sửa tiêu đề, mô tả, ngày. */
  canEdit: boolean;
  canDelete: boolean;
  /** Bật/tắt hiển thị (chỉ chủ hồ sơ). */
  canChangeVisibility: boolean;
  /** Gắn người, sự kiện (chỉ tư liệu của kho). */
  canTag: boolean;
}

export type ArchiveSort = "newest" | "oldest";

export interface ArchiveQuery {
  kind?: AssetKind;
  source?: AssetSource;
  personId?: string;
  eventId?: string;
  albumId?: string;
  uploadedById?: string;
  /** Ngày bắt đầu (YYYY-MM-DD hoặc ISO), tính cả ngày đó. */
  from?: string;
  /** Ngày kết thúc (YYYY-MM-DD hoặc ISO), tính cả ngày đó. */
  to?: string;
  q?: string;
  sort?: ArchiveSort;
  cursor?: string;
  limit?: number;
}

export interface ArchiveListResponse {
  assets: ArchiveAsset[];
  nextCursor: string | null;
}

export interface ArchiveAlbum {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  assetCount: number;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  /** Người tạo album hoặc OWNER. */
  canEdit: boolean;
}

export interface ArchiveLimits {
  imageBytes: number;
  videoBytes: number;
  documentBytes: number;
  imageFormats: string[];
  videoFormats: string[];
  documentFormats: string[];
}

/** `GET /trees/{treeId}/archive/summary`: dữ liệu cho bộ lọc và các chế độ xem. */
export interface ArchiveSummary {
  treeName: string;
  isOwner: boolean;
  /** Tải tư liệu thẳng vào kho, tạo album. */
  canContribute: boolean;
  total: number;
  kinds: Record<AssetKind, number>;
  sources: Record<AssetSource, number>;
  albums: ArchiveAlbum[];
  people: Array<{
    person: LinkedPerson;
    avatarUrl: string | null;
    count: number;
  }>;
  events: Array<{
    id: string;
    title: string;
    startAt: string;
    coverUrl: string | null;
    count: number;
  }>;
  uploaders: Array<{ id: string; name: string; count: number }>;
  limits: ArchiveLimits;
}

/** Chữ ký để trình duyệt tải ảnh, video thẳng lên Cloudinary. */
export interface AssetUploadSignature extends CloudinarySignature {
  resourceType: "image" | "video";
  /** Gửi kèm đúng giá trị này khi tải lên (đã nằm trong chữ ký). */
  allowedFormats: string;
}

export interface AssetMetaInput {
  title?: string | null;
  description?: string | null;
  takenAt?: string | null;
  /** Chỉ tư liệu của kho. */
  personIds?: string[];
  /** Chỉ tư liệu của kho. */
  eventIds?: string[];
  /** Thêm ngay vào album (tư liệu của kho). */
  albumId?: string | null;
  /** Chỉ tư liệu hồ sơ. Mặc định ẩn. */
  isVisible?: boolean;
}

/** Đăng ký ảnh, video vừa tải lên Cloudinary. */
export interface AssetUploadInput extends AssetMetaInput {
  kind: "IMAGE" | "VIDEO";
  url: string;
  publicId: string;
  mimeType?: string | null;
  format?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface AssetLinkInput extends AssetMetaInput {
  url: string;
}

export type AssetUpdateInput = Omit<AssetMetaInput, "albumId">;

export interface AlbumInput {
  name: string;
  description?: string | null;
}

export interface AlbumUpdateInput {
  name?: string;
  description?: string | null;
  coverAssetId?: string | null;
}

export interface AlbumAssetsInput {
  assetIds: string[];
}

/** `GET /me/assets`: tư liệu trên trang cá nhân. */
export interface MyAssetsResponse {
  assets: ArchiveAsset[];
  /** Gia phả mà tư liệu đang hiện được (đã liên kết hồ sơ, không tính khách). */
  visibleInTrees: Array<{ id: string; name: string }>;
  limits: ArchiveLimits;
}
