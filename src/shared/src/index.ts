import type { KinshipOverrides, KinshipPresetId } from "./kinship/catalog.js";
import type { DeathDate, PartialDate, PersonPrivacyField } from "./person/index.js";
import type { RuleSettings } from "./rules/definitions.js";
import type { NotificationCategory } from "./notifications/index.js";
import type { UserSettings } from "./settings/index.js";

export type { ThemeId, UserSettings } from "./settings/index.js";

export type {
  DeathCalendar,
  DeathDate,
  PartialDate,
  PartialDatePrecision,
  PersonPrivacyField,
} from "./person/index.js";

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
  /** Quản trị viên hệ thống (SystemRole ADMIN). Không liên quan tới vai trò trong gia phả. */
  isAdmin: boolean;
  /** Cài đặt đi theo tài khoản (theme). Luôn đầy đủ: máy chủ điền mặc định khi chưa lưu. */
  settings: UserSettings;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface MeResponse extends AuthUser {
  memberships: unknown[];
}

/** `GET /auth/account/deletion`: tài khoản có tự xóa được không và xác nhận bằng cách nào. */
export interface AccountDeletionStatus {
  /** PASSWORD: nhập mật khẩu. EMAIL_CODE: tài khoản chưa có mật khẩu, nhập mã gửi qua email. */
  method: "PASSWORD" | "EMAIL_CODE";
  /** Quản trị viên hệ thống không tự xóa được tài khoản. */
  isAdmin: boolean;
  /** Gia phả tài khoản đang là trưởng họ: phải xóa hết trước khi xóa tài khoản. */
  ownedTrees: Array<{ id: string; name: string; memberCount: number }>;
  canDelete: boolean;
}

/** `POST /auth/account/delete`: `password` với method PASSWORD, `code` với method EMAIL_CODE. */
export interface DeleteAccountRequest {
  password?: string;
  code?: string;
}

/** `POST /auth/account/deletion-code`: đã gửi mã xác nhận xóa tài khoản. */
export interface AccountDeletionCodeResponse {
  message: string;
  expiresInSeconds: number;
  resendInSeconds: number;
}

/** Một vi phạm quy tắc gia phả trả về khi thao tác bị chặn hoặc cần xác nhận. */
export interface RuleViolationView {
  rule: string;
  level: "ENFORCE" | "WARN";
  message: string;
  personIds: string[];
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Array<{ field: string; message: string }>;
    /**
     * `RULE_VIOLATION` (400): các vi phạm chặn thao tác. `RULE_WARNINGS` (409): các cảnh báo, gửi lại với `acceptWarnings: true` để vẫn lưu.
     * `RULE_SETTINGS_CONFLICT` (409): chuyển quy tắc sang Áp dụng trong khi cây đang có dữ liệu vi phạm.
     */
    violations?: RuleViolationView[];
  };
}

/** `GET/PUT /trees/{treeId}/rules`: cài đặt quy tắc của một gia phả. */
export interface TreeRuleSettingsResponse {
  treeName: string;
  /** Chỉ trưởng họ đổi được. */
  canEdit: boolean;
  /** Chỉ gồm phần khác mặc định. */
  settings: RuleSettings;
  updatedAt: string | null;
}

/** Nam, nữ, khác. "Khác" gồm cả trường hợp chưa xác định giới tính. */
export type Gender = "MALE" | "FEMALE" | "OTHER";
export type ParentKind = "BIOLOGICAL" | "ADOPTIVE";
/** Chưa kết hôn: sống chung, có con chung nhưng chưa cưới. Không có trạng thái góa. */
export type MarriageStatus = "UNMARRIED" | "MARRIED" | "SEPARATED" | "DIVORCED";
export type PrimitiveRelationshipType = "PARENT_CHILD" | "SPOUSE";
/**
 * Quan hệ của tài khoản với gia phả. OWNER là người tạo, duy nhất, có mọi quyền.
 * MEMBER đã map với một người trong cây. GUEST được mời nhưng chưa map.
 * Quyền ghi của MEMBER và GUEST là các nhánh được giao quản lý: người gốc, con cháu và
 * vợ/chồng của họ (cấu trúc cây và hồ sơ chưa liên kết tài khoản).
 */
export type TreeRole = "OWNER" | "MEMBER" | "GUEST";
export type TreeVisibility = "PRIVATE" | "PUBLIC";

/** Một điểm trên bản đồ, tọa độ WGS 84 (như GPS, Google Maps, OpenStreetMap). */
export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface FamilyTreeSummary {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  /** Địa chỉ dạng chữ của dòng họ (quê gốc, nhà thờ họ). */
  originPlace: string | null;
  /** Vị trí dòng họ trên bản đồ. */
  location: GeoPoint | null;
  personCount: number;
  updatedAt: string;
  /** Tài khoản tạo gia phả (cũng là trưởng họ). */
  createdBy: { id: string; name: string };
  myRole: TreeRole;
  visibility: TreeVisibility;
  /** Hồ sơ của chính tài khoản trong gia phả này. */
  myPersonId: string | null;
  canCreateEvent: boolean;
  /** OWNER, hoặc tài khoản còn quyền tải tư liệu thẳng vào kho lưu trữ. */
  canContributeArchive: boolean;
  /** OWNER, hoặc tài khoản được trưởng họ cho phép xuất Excel và ảnh sơ đồ. */
  canExport: boolean;
  /** OWNER, hoặc đang quản lý ít nhất một nhánh (giao tiếp được nhánh con). */
  canDelegate: boolean;
  /** Quản trị viên đang tạm khóa gia phả: mọi API của gia phả trả TREE_SUSPENDED. */
  isSuspended: boolean;
  /**
   * Người xem không phải thành viên (chưa đăng nhập hoặc chưa được mời) đang xem gia phả công
   * khai: chỉ đọc cây, thành viên, quan hệ, dòng thời gian, kho lưu trữ và tổng quan.
   */
  publicView: boolean;
}

/** Quyền của người đang xem trên từng người trong cây, server tính sẵn. */
export interface TreePermissions {
  isOwner: boolean;
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  /** Xuất Excel danh sách thành viên, quan hệ và ảnh sơ đồ. */
  canExport: boolean;
  /** Thay đổi của người xem phải được trưởng họ duyệt. Trưởng họ luôn false. */
  requiresApproval: boolean;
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
  /** Người gốc của các nhánh người xem được giao quản lý (trưởng họ: rỗng, vì quản lý cả cây). */
  branchRootIds: string[];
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
  location?: GeoPoint | null;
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
  birthDate: PartialDate | null;
  deathDate: DeathDate | null;
  isDeceased: boolean;
}

export interface PrimitiveRelationship {
  id: string;
  type: PrimitiveRelationshipType;
  fromPersonId: string;
  toPersonId: string;
  parentKind: ParentKind | null;
  /**
   * Thứ tự con trong cặp cha mẹ, 1 là con lớn nhất. Con chung có cùng số ở cả hai cạnh cha và mẹ.
   * Con chỉ có một cha/mẹ trong cây có dãy số riêng của người đó.
   */
  birthOrder: number | null;
  marriageStatus: MarriageStatus | null;
  /** Cặp thứ mấy của người trong dòng (vợ/chồng thứ mấy). */
  marriageOrder: number | null;
}

export interface RelationshipInput {
  type: PrimitiveRelationshipType;
  fromPersonId: string;
  toPersonId: string;
  parentKind?: ParentKind | null;
  birthOrder?: number | null;
  marriageStatus?: MarriageStatus | null;
  marriageOrder?: number | null;
  /** Đã xem và chấp nhận các cảnh báo quy tắc (lần gửi trước nhận `RULE_WARNINGS`). */
  acceptWarnings?: boolean;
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
  birthDate: PartialDate | null;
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
  birthPlace: string | null;
  deathPlace: string | null;
  hometown: string | null;
  occupation: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** Vị trí của địa chỉ trên bản đồ. Riêng tư cùng địa chỉ. */
  addressLocation: GeoPoint | null;
  biography: string | null;
  /** Tiểu sử có phần do AI viết, chưa được xác nhận: hiện nhãn "AI tạo" (LMS-015). */
  biographyAiGenerated: boolean;
  notes: string | null;
  burialPlace: string | null;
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
  /** Các trường Riêng tư. Chỉ trả cho người sửa được hồ sơ, người khác nhận null. */
  privateFields: PersonPrivacyField[] | null;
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
  birthDate: PartialDate | null;
  birthPlace: string | null;
  deathDate: DeathDate | null;
  deathPlace: string | null;
  isDeceased: boolean;
  hometown: string | null;
  occupation: string | null;
  phone: string | null;
  email: string | null;
  title: string | null;
  address: string | null;
  burialPlace: string | null;
}

export interface PersonListResponse {
  tree: FamilyTreeSummary;
  persons: PersonListItem[];
}

export type PersonUpdateInput = Partial<{
  fullName: string;
  preferredName: string | null;
  gender: Gender;
  birthDate: PartialDate | null;
  birthPlace: string | null;
  /** Người còn sống (false) thì server xóa mọi thông tin về mất. */
  isDeceased: boolean;
  deathDate: DeathDate | null;
  deathPlace: string | null;
  hometown: string | null;
  occupation: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** Vị trí của địa chỉ trên bản đồ. Riêng tư cùng địa chỉ. */
  addressLocation: GeoPoint | null;
  biography: string | null;
  /** true khi lưu bản nháp AI; người sửa hồ sơ xác nhận đã kiểm tra thì gửi false (LMS-015). */
  biographyAiGenerated: boolean;
  notes: string | null;
  burialPlace: string | null;
  avatarUrl: string | null;
  avatarPublicId: string | null;
  /** Các trường Riêng tư. Chỉ người sửa được hồ sơ gửi được. */
  privateFields: PersonPrivacyField[];
  /** Đã xem và chấp nhận các cảnh báo quy tắc (lần gửi trước nhận `RULE_WARNINGS`). */
  acceptWarnings: boolean;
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
  /** Bắt buộc, không có giá trị mặc định. */
  gender: Gender;
  relation?: PersonCreateRelation | null;
};

export interface PersonVisibilityInput {
  privateFields: PersonPrivacyField[];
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
  /** Id của sự kiện (cả ngày sinh, ngày mất): trang chi tiết, cảm xúc, bình luận, tư liệu. */
  eventId: string | null;
  /** Ngày sinh, ngày mất: người có ngày đó. */
  personId: string | null;
  /** Sự kiện: người tạo (`code`: mã số hồ sơ của họ trong gia phả). Null với ngày sinh, ngày mất. */
  createdBy: { id: string; name: string; avatarUrl: string | null; code: number | null } | null;
  /** Sự kiện: số người được mời và số người đã nhận lời. */
  invitedCount: number;
  acceptedCount: number;
  /** Sự kiện: vài người đã nhận lời (có tài khoản), theo thứ tự nhận lời. */
  participants: TimelinePerson[];
  /** Sự kiện: tổng số tư liệu (ảnh, video, tài liệu, liên kết). */
  mediaCount: number;
  /** Sự kiện: số ảnh, video xem trước được (công khai) và vài cái mới nhất (ảnh thu nhỏ). */
  visualCount: number;
  mediaPreview: Array<{ id: string; url: string; kind: "IMAGE" | "VIDEO" }>;
  /** Sự kiện: tư liệu còn lại (tài liệu, liên kết, file riêng tư), vài cái mới nhất. */
  filePreview: TimelineFile[];
  /** Sự kiện: cảm xúc và số bình luận. */
  reactions: ReactionSummary;
  commentCount: number;
  /** Sự kiện: lời mời của người đang xem, null nếu không được mời. */
  myInvitationStatus: "PENDING" | "ACCEPTED" | "DECLINED" | null;
  /** Ngày sinh, ngày mất: giới tính và đã mất, để vẽ ảnh đại diện mặc định. */
  personGender: Gender | null;
  personDeceased: boolean;
}

export interface TimelinePerson {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface TimelineFile {
  id: string;
  kind: AssetKind;
  name: string;
  format: string | null;
  bytes: number | null;
  isPrivate: boolean;
}

export type ReactionType = "LIKE" | "LOVE" | "CARE" | "HAHA" | "WOW" | "SAD";

export interface ReactionSummary {
  /** Số lượt theo từng loại (chỉ có các loại có người chọn). */
  counts: Partial<Record<ReactionType, number>>;
  total: number;
  /** Cảm xúc của người đang xem. */
  mine: ReactionType | null;
}

export interface ReactionInput {
  type: ReactionType;
}

/** Danh sách người đã bày tỏ cảm xúc (mới nhất trước). */
export interface ReactionListResponse {
  reactions: Array<{ user: TimelinePerson; type: ReactionType; createdAt: string }>;
}

/** Ảnh, video, tệp đính kèm bình luận. */
export interface EventCommentAttachment {
  id: string;
  kind: "IMAGE" | "VIDEO" | "DOCUMENT";
  url: string;
  /** Ảnh thu nhỏ (ảnh, khung đầu video). */
  thumbnailUrl: string | null;
  name: string;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
}

/** Tệp đã tải lên Cloudinary bằng chữ ký của bình luận, gửi kèm khi đăng bình luận. */
export interface EventCommentAttachmentInput {
  kind: EventCommentAttachment["kind"];
  url: string;
  publicId: string;
  name: string;
  mimeType?: string | null;
  format?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface EventComment {
  id: string;
  attachments: EventCommentAttachment[];
  /** Bình luận gốc khi đây là trả lời (chỉ một cấp). */
  parentId: string | null;
  /** Có thể chứa người được gắn tên dạng `@[Tên](userId)`. */
  content: string;
  /** Null khi tài khoản tác giả đã bị xóa. */
  author: TimelinePerson | null;
  createdAt: string;
  reactions: ReactionSummary;
  /** Tác giả, người tạo sự kiện hoặc trưởng họ. */
  canDelete: boolean;
}

export interface EventCommentsResponse {
  comments: EventComment[];
  /** Thành viên có tài khoản trong gia phả: gắn tên được trong bình luận. */
  mentionable: TimelinePerson[];
}

export interface EventCommentInput {
  /** Có thể để trống khi có tệp đính kèm. */
  content: string;
  /** Tối đa 10 tệp. */
  attachments?: EventCommentAttachmentInput[];
  /** Trả lời bình luận này. Trả lời một phản hồi thì máy chủ gắn vào bình luận gốc. */
  parentId?: string | null;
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
  /** Ghim địa điểm trên bản đồ. Null để bỏ ghim. */
  locationPoint?: GeoPoint | null;
  startAt: string;
  endAt: string;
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
  category: EventCategory | "BIRTH" | "DEATH";
  description: string | null;
  location: string | null;
  locationPoint: GeoPoint | null;
  coverUrl: string | null;
  startAt: string;
  /** Null với sự kiện cũ tạo trước khi thời gian kết thúc là bắt buộc. */
  endAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Null với sự kiện ngày sinh, ngày mất (không có người tổ chức). */
  createdBy: { id: string; name: string; email: string } | null;
  /** Sự kiện ngày sinh, ngày mất tự tạo từ hồ sơ: chỉ xem, tiêu đề và thời gian theo hồ sơ. */
  milestone: {
    kind: "BIRTH" | "DEATH";
    person: {
      id: string;
      fullName: string;
      avatarUrl: string | null;
      gender: Gender;
      isDeceased: boolean;
    };
  } | null;
  reactions: ReactionSummary;
  commentCount: number;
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
  /** Nhóm hiển thị, suy ra từ `type` (xem `@family-tree/shared-types/notifications`). */
  category: NotificationCategory;
  sourceType: string;
  sourceName: string;
  title: string;
  message: string;
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  /** Tối đa 200 thông báo mới nhất. */
  notifications: AppNotification[];
  /** Tổng số chưa đọc, kể cả thông báo cũ hơn 200 bản đầu. */
  unreadCount: number;
}

export interface LinkedPerson {
  id: string;
  fullName: string;
  /** Mã số trong gia phả, null nếu người này không còn trong gia phả. */
  code: number | null;
}

/** Người kèm ảnh đại diện (không có ảnh thì hiện chữ cái đầu theo màu giới tính). */
export interface PersonBrief extends LinkedPerson {
  avatarUrl: string | null;
  gender: Gender;
}

/** Quyền quản lý nhánh của `person`: người đó, con cháu và vợ/chồng của họ. */
export interface TreeGrant {
  id: string;
  person: LinkedPerson;
  /** Người đã giao quyền, null nếu tài khoản đó đã bị xóa. */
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
  canExport: boolean;
  /** Thay đổi của tài khoản này phải được trưởng họ duyệt. Trưởng họ luôn false. */
  requiresApproval: boolean;
  /**
   * Người xem bật/tắt được chế độ duyệt của tài khoản này: trưởng họ, hoặc người đã giao nhánh
   * cho tài khoản này mà chính mình không bị bật chế độ duyệt.
   */
  canChangeApproval: boolean;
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
  canExport?: boolean;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  /** `code`: mã số hồ sơ tài khoản đang liên kết trong gia phả này. */
  actor: { id: string; name: string; code: number | null } | null;
  targetUser: { id: string; name: string; code: number | null } | null;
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
  gender: Gender;
  birthDate: PartialDate | null;
  birthPlace: string | null;
  deathDate: DeathDate | null;
  deathPlace: string | null;
  isDeceased: boolean;
  hometown: string | null;
  occupation: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** Vị trí của địa chỉ trên bản đồ. Riêng tư cùng địa chỉ. */
  addressLocation: GeoPoint | null;
  biography: string | null;
  notes: string | null;
  burialPlace: string | null;
  avatarUrl: string | null;
}

/**
 * `GET /me/profile` → `details`. Đã liên kết hồ sơ thì sửa ở đây ghi luôn vào các hồ sơ đó.
 * Gỡ liên kết thì bản này vẫn còn.
 */
export interface UserProfileDetail extends Omit<PersonProfileFields, "gender"> {
  /** Null khi chưa lưu hồ sơ lần nào và chưa liên kết: giới tính không có giá trị mặc định. */
  gender: Gender | null;
  avatarPublicId: string | null;
  privateFields: PersonPrivacyField[];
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
    location: GeoPoint | null;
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
  fields: Partial<Record<PersonPrivacyField, unknown>>;
}

// ── Trang tổng quan gia phả ────────────────────────────────────────────────

/** Thông tin chung của dòng họ. Cuốn gia phả PDF lấy nội dung từ đây. */
export interface TreeProfile {
  id: string;
  name: string;
  /** Giới thiệu chung, in thành lời giới thiệu của cuốn gia phả. */
  description: string | null;
  /** Địa chỉ dạng chữ của dòng họ. */
  originPlace: string | null;
  /** Vị trí dòng họ trên bản đồ. */
  location: GeoPoint | null;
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
  /** Giới tính khác (gồm cả chưa xác định). */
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
    /** Giới tính khác (gồm cả chưa xác định). */
    otherGenderCount: number;
    livingCount: number;
  }>;
  /** Số người theo thập niên sinh (1950 là 1950–1959), chỉ tính người có năm sinh. */
  birthDecades: Array<{ decade: number; count: number }>;
  /** Tuổi thọ trung bình (năm) của người đã mất có đủ năm sinh và năm mất. */
  averageLifespan: { years: number; basedOn: number } | null;
  /** Tuổi trung bình của người còn sống có năm sinh. */
  averageAge: { years: number; basedOn: number } | null;
  /** Người còn sống lớn tuổi nhất (theo năm sinh). */
  oldestLiving: { personId: string; name: string; age: number } | null;
  /** Người đã mất sống thọ nhất (đủ năm sinh và năm mất). */
  longestLived: { personId: string; name: string; years: number } | null;
  /** Gia đình là một nhóm con chung cha mẹ (hoặc chung một cha/mẹ khi chỉ ghi một người). */
  families: {
    count: number;
    /** Số con trung bình mỗi gia đình, làm tròn 1 chữ số thập phân. */
    averageChildren: number | null;
    maxChildren: number;
  };
  /** Số tài khoản đã liên kết với một hồ sơ trong gia phả. */
  linkedAccountCount: number;
  /**
   * Tháp tuổi của người còn sống có năm sinh: nhóm 10 tuổi (from = 0, 10, 20…; nhóm 90 gộp
   * từ 90 tuổi trở lên), chia theo giới tính. Gồm các nhóm từ 0 tới nhóm cao nhất có người.
   */
  ageGroups: Array<{
    from: number;
    maleCount: number;
    femaleCount: number;
    otherGenderCount: number;
  }>;
  /** Số gia đình theo số con, ví dụ { children: 2, families: 7 }: 7 gia đình có 2 con. */
  childrenDistribution: Array<{ children: number; families: number }>;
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
  /** 5 ngày giỗ gần nhất sắp tới (trong vòng một năm âm lịch). */
  upcomingAnniversaries: UpcomingAnniversary[];
  /** 5 sự kiện gần nhất sắp diễn ra. */
  upcomingEvents: UpcomingEvent[];
  latestBook: { id: string; name: string; createdAt: string } | null;
}

export interface TreeProfileUpdateInput {
  name?: string;
  description?: string | null;
  originPlace?: string | null;
  /** null là bỏ vị trí trên bản đồ. */
  location?: GeoPoint | null;
  originStory?: string | null;
  clanRules?: string | null;
  coverUrl?: string | null;
  coverPublicId?: string | null;
}

// ── Xuất cuốn gia phả PDF ──────────────────────────────────────────────────

export type BookSection =
  "intro" | "charts" | "entries" | "deaths" | "rules" | "index";

export type BookPaperSize = "A4" | "A3";

/**
 * Hướng của sơ đồ cây. Dọc: các đời xếp từ trên xuống, anh chị em từ trái sang phải.
 * Ngang: các đời xếp từ trái sang phải, anh chị em từ trên xuống.
 */
export type ChartDirection = "vertical" | "horizontal";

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
  chartDirection: ChartDirection;
  sections: BookSection[];
  includePhotos: boolean;
}

/** `GET /trees/{treeId}/book`: dữ liệu cho màn hình xuất gia phả. */
export interface BookOverview {
  treeName: string;
  canManage: boolean;
  /** Tổ tiên đời đầu, người bắt đầu cuốn gia phả. */
  defaultRoot: { personId: string; name: string } | null;
  /** Số đời của gia phả, tính từ tổ tiên đời đầu (0 nếu chưa có ai). */
  generationCount: number;
  /** Các phần có dữ liệu để in. */
  availableSections: BookSection[];
  files: BookFile[];
  limits: {
    maxPersons: number;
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
  /** Hướng các sơ đồ trong sách. Sơ đồ ngang in trên trang khổ dọc. */
  chartDirection: ChartDirection;
  includePhotos: boolean;
  /** Các phần cần in, theo đúng thứ tự in. */
  sections: BookSection[];
}
// ── Chatbot gia phả (LMS-016) ──────────────────────────────────────────────

export type ChatImageMimeType = "image/jpeg" | "image/png" | "image/webp";

/** Ảnh gửi kèm câu hỏi (LMS-019). Không lưu trên server, chỉ gửi cho model rồi bỏ. */
export interface ChatImage {
  mimeType: ChatImageMimeType;
  /** Nội dung ảnh dạng base64 (không có tiền tố `data:`). */
  data: string;
}

export type ChatFileKind = "pdf" | "docx" | "txt";

/**
 * Tệp gửi kèm câu hỏi (Task 23). PDF gửi nguyên (base64) cho model đọc; Word (.docx) và TXT được
 * trình duyệt đọc ra chữ rồi gửi chữ. Không lưu trên server, chỉ lưu tên tệp.
 */
export type ChatFile =
  | { kind: "pdf"; name: string; data: string }
  | { kind: "docx" | "txt"; name: string; text: string };

/**
 * Body của `POST /trees/{treeId}/chat`. Phản hồi là luồng SSE gồm các `ChatStreamEvent`.
 * Máy chủ tự lấy các lượt gần nhất của cuộc trò chuyện từ cơ sở dữ liệu làm ngữ cảnh,
 * client không gửi lịch sử.
 */
export interface ChatRequest {
  question: string;
  /** Cuộc trò chuyện đang mở. Không có thì máy chủ tạo cuộc mới (id trả về trong sự kiện `start`). */
  conversationId?: string;
  /**
   * Hỏi lại một câu bị lỗi hoặc đã dừng: id câu hỏi cũ. Câu hỏi đó và câu trả lời của nó bị xóa
   * trước khi lưu câu mới.
   */
  retryOf?: string;
  /** Tối đa 1 ảnh mỗi câu hỏi. Ảnh không được lưu. */
  image?: ChatImage;
  /** Tối đa 1 tệp mỗi câu hỏi, không gửi cùng ảnh. Tệp không được lưu. */
  file?: ChatFile;
  /**
   * Người hay sự kiện người dùng đang hỏi về (mở chat từ nút "Hỏi AI" trên trang đó). Câu hỏi
   * không nói rõ là ai ("người này", "sự kiện này") thì hiểu là hỏi về đối tượng này. Id không
   * thuộc gia phả thì máy chủ bỏ qua.
   */
  about?: ChatAbout;
}

/** Ô nhập có nút ✨ AI viết giúp (Task 15). */
export type AiAssistField =
  | "biography"
  | "notes"
  | "eventDescription"
  | "assetDescription"
  | "treeDescription"
  | "originStory";

/**
 * - `draft`: viết nháp từ thông tin trên trang (ô đang trống hoặc viết lại từ đầu).
 * - `improve`: viết lại cho mạch lạc, trang trọng hơn, giữ nguyên ý.
 * - `shorten`: rút gọn.
 * - `proofread`: chỉ sửa chính tả, dấu câu.
 * - `custom`: làm theo yêu cầu riêng của người dùng (`instruction` bắt buộc).
 */
export type AiAssistAction = "draft" | "improve" | "shorten" | "proofread" | "custom";

/**
 * Body của `POST /ai/assist`. Kết quả chỉ để người dùng xem lại, không tự lưu.
 * `context` là thông tin người dùng đang thấy trên trang (tên người, tên và ngày sự kiện…), khóa
 * hợp lệ tùy theo `field`.
 */
export interface AiAssistRequest {
  field: AiAssistField;
  action: AiAssistAction;
  /** Nội dung đang có trong ô (có thể rỗng khi viết nháp). */
  text: string;
  /** Yêu cầu thêm, tối đa 300 ký tự, ví dụ "viết trang trọng, nhắc việc cụ đi bộ đội". */
  instruction?: string;
  context?: Record<string, string>;
  /**
   * Chỉ cho ô tiểu sử trên hồ sơ thành viên (Task 16): máy chủ đọc thêm dữ liệu gia phả của người
   * này (cha mẹ, anh chị em, vợ chồng, con cháu, sự kiện) theo đúng quyền xem của người hỏi.
   * Người hỏi phải sửa được hồ sơ đó.
   */
  person?: { treeId: string; personId: string };
  /**
   * Chỉ cho ô giới thiệu và nguồn gốc dòng họ ở trang Tổng quan (Task 17): máy chủ đọc thêm số liệu
   * cả dòng họ (tổ tiên đời đầu, số đời, các nhánh chính…). Chỉ trưởng họ dùng được.
   */
  tree?: { treeId: string };
  /**
   * Chỉ cho ô mô tả sự kiện (Task 18): máy chủ đọc thêm dữ liệu gia phả liên quan, ví dụ người
   * được giỗ nêu đủ họ tên trong tên sự kiện (ngày giỗ âm lịch, giỗ lần thứ mấy, con cháu), thứ và
   * ngày âm của ngày bắt đầu, khách đã mời. `startAt` là giá trị ô ngày giờ của form
   * ("2026-12-06T09:00"), có thể chưa lưu.
   */
  event?: { treeId: string; eventId?: string; category?: EventCategory; startAt?: string };
  /**
   * Chỉ cho ô tiểu sử (LMS-015): STORY (mặc định) là văn xuôi tự nhiên, PHA_KY là mục phả ký
   * theo lối gia phả truyền thống.
   */
  style?: BiographyStyle;
}

/** Kiểu bản nháp tiểu sử (LMS-015). */
export type BiographyStyle = "STORY" | "PHA_KY";

/** Năm hoặc tên riêng trong bản nháp mà không có trong dữ liệu gửi cho AI: cần người đọc kiểm tra. */
export interface BiographyDraftWarning {
  kind: "YEAR" | "NAME";
  text: string;
}

/** Body của `POST /trees/{treeId}/ai/branch-summary`: tóm tắt nhánh do một người đứng đầu. */
export interface AiBranchSummaryRequest {
  personId: string;
  /** Yêu cầu thêm, tối đa 300 ký tự, ví dụ "viết ngắn để đọc trong buổi họp họ". */
  instruction?: string;
}

/** Hạn mức hỏi AI trong ngày của tài khoản (dùng chung giữa Hỏi đáp AI và AI viết giúp). */
export interface AiQuotaResponse {
  /** Số lượt hỏi AI còn lại hôm nay. */
  remainingToday: number;
  /** Tổng số lượt hỏi AI mỗi ngày. */
  dailyQuestions: number;
  /** Thời điểm hạn mức được làm mới (ISO 8601). */
  resetsAt: string;
}

export interface AiAssistResponse extends AiQuotaResponse {
  text: string;
  /** Chỉ ô tiểu sử (LMS-015): năm, tên riêng trong bản viết không có trong dữ liệu gửi cho AI. */
  warnings?: BiographyDraftWarning[];
  /** Người này còn sống và dòng họ không chia sẻ chi tiết với AI (ADR-0008): bản viết chỉ dựa trên phần còn lại. */
  detailsHidden?: boolean;
}

// ── Trích người và quan hệ từ ảnh, PDF gia phả (Task 21) ─────────────────

export type AiExtractFileType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

/** Body của `POST /trees/{treeId}/ai/extract`. File không được lưu, chỉ gửi cho model đọc. */
export interface AiExtractRequest {
  file: { mimeType: AiExtractFileType; data: string; name?: string };
  /** Gợi ý thêm, tối đa 300 ký tự, ví dụ "trang 3, dòng họ Lê Đình, chữ viết tay". */
  hint?: string;
}

export type AiExtractConfidence = "high" | "medium" | "low";

export interface ExtractedDate {
  year: number;
  month: number | null;
  day: number | null;
  calendar: "SOLAR" | "LUNAR";
}

/** Một người đọc được trong tài liệu. `ref` dùng để nối quan hệ, không phải id trong gia phả. */
export interface ExtractedPerson {
  ref: string;
  fullName: string;
  gender: "MALE" | "FEMALE" | "OTHER" | null;
  isDeceased: boolean | null;
  birthDate: ExtractedDate | null;
  deathDate: ExtractedDate | null;
  birthPlace: string | null;
  hometown: string | null;
  burialPlace: string | null;
  occupation: string | null;
  title: string | null;
  notes: string | null;
  /** "Đời thứ N" nếu tài liệu ghi. */
  generation: number | null;
  confidence: AiExtractConfidence;
  /** Đoạn chữ gốc ngắn trong tài liệu có thông tin người này, để đối chiếu. */
  sourceText: string | null;
  /** Hồ sơ có sẵn trong gia phả có thể là người này (cùng họ tên, năm sinh gần). */
  matches: Array<{ personId: string; name: string; born: string | null; link: string }>;
}

/** PARENT_CHILD: `fromRef` là bố/mẹ, `toRef` là con. SPOUSE: vợ chồng. */
export interface ExtractedRelationship {
  type: "PARENT_CHILD" | "SPOUSE";
  fromRef: string;
  toRef: string;
  parentKind: "BIOLOGICAL" | "ADOPTIVE" | null;
  birthOrder: number | null;
  confidence: AiExtractConfidence;
}

export interface AiExtractResponse {
  /** Tài liệu là gì, đọc được bao nhiêu người. */
  summary: string;
  persons: ExtractedPerson[];
  relationships: ExtractedRelationship[];
  /** Chỗ đọc không rõ, dữ liệu bị bỏ, cần kiểm tra lại. */
  warnings: string[];
  model: string;
  remainingToday: number;
}

// ── Lưu người đọc được vào gia phả (Task 22) ──────────────────────────────

// ── Lịch sử thay đổi gia phả ──────────────────────────────────────────────

export type TreeChangeKind =
  | "PERSON_CREATED"
  | "PERSON_UPDATED"
  | "PERSON_DELETED"
  | "RELATIONSHIP_CREATED"
  | "RELATIONSHIP_UPDATED"
  | "RELATIONSHIP_DELETED"
  | "ACCOUNT_LINKED"
  | "ACCOUNT_UNLINKED";

/**
 * Cách thay đổi được ghi: DIRECT (ghi thẳng), PUBLISHED (tự xuất bản bản nháp),
 * APPROVED (trưởng họ duyệt bản nháp), AI_IMPORT (nhập từ tài liệu), ACCOUNT (liên kết tài khoản).
 */
export type TreeChangeSource = "DIRECT" | "PUBLISHED" | "APPROVED" | "AI_IMPORT" | "ACCOUNT";

export interface TreeChangeEntry {
  id: string;
  /** Các thay đổi ghi cùng một lần có cùng batchId. */
  batchId: string;
  kind: TreeChangeKind;
  source: TreeChangeSource;
  entityType: "PERSON" | "RELATIONSHIP";
  entityId: string;
  /** Nhãn lúc ghi ("#12 Nguyễn Văn A", "#1 A – #2 B"). */
  entityLabel: string;
  personIds: string[];
  /**
   * Người làm. Có `approvedBy` thì đây là người đề xuất, trưởng họ đã duyệt.
   * `code`: mã số hồ sơ tài khoản đang liên kết trong gia phả này (để phân biệt người trùng tên).
   */
  actor: { id: string | null; name: string; role: TreeRole; code: number | null };
  approvedBy: { id: string | null; name: string; code: number | null } | null;
  /** Giá trị trước/sau của các trường đã đổi (tạo: chỉ có after, xóa: chỉ có before). */
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  /** Trường Riêng tư đã đổi: chỉ có tên, không có giá trị. */
  privateFields: string[];
  /** Tên kèm mã của người được nhắc tới trong before/after/details (theo id). */
  names: Record<string, string>;
  details: Record<string, unknown> | null;
  note: string | null;
  createdAt: string;
}

export interface TreeChangeListResponse {
  entries: TreeChangeEntry[];
  /** Có thêm bản ghi cũ hơn: gửi lại làm `cursor`. */
  nextCursor: string | null;
}

// ── Bản nháp chỉnh sửa gia phả ─────────────────────────────────────────────

/** Loại thao tác trong bản nháp. */
export type DraftOpKind =
  | "PERSON_CREATE"
  | "PERSON_UPDATE"
  | "PERSON_DELETE"
  | "REL_CREATE"
  | "REL_UPDATE"
  | "REL_DELETE";

/**
 * Người và quan hệ mới trong bản nháp (chưa có trong cây) có id bắt đầu bằng "draft:".
 * Quan hệ tạo cùng người mới có id "draft:<ref>~<số thứ tự>".
 */
export type DraftId = `draft:${string}`;

/** Đánh dấu một người hoặc quan hệ khi xem bản nháp. */
export type DraftMark = "ADDED" | "MODIFIED" | "REMOVED";

/**
 * Trạng thái một thao tác so với cây hiện tại:
 * - OK: áp dụng được.
 * - SOFT_CONFLICT: áp dụng được, nhưng người khác đã đổi cùng trường sau khi soạn (ghi đè cần xác nhận).
 * - STALE: không áp dụng được nữa (người hay quan hệ đã bị xóa, mất quyền, vi phạm quy tắc…).
 */
export type DraftOpState = "OK" | "SOFT_CONFLICT" | "STALE";

/** Một trường bị người khác đổi sau khi soạn: giá trị lúc soạn, hiện tại và đề xuất. */
export interface DraftFieldConflict {
  field: string;
  base: unknown;
  current: unknown;
  proposed: unknown;
}

export interface DraftOpStatus {
  opId: string;
  seq: number;
  kind: DraftOpKind;
  /** "Thêm Lê Thị Hoa làm con của #3 Lê Đình Thọ", "Sửa hồ sơ #12 …". */
  label: string;
  /** Người hoặc quan hệ của thao tác (id trong bản nháp), để mở xem. */
  targetId: string | null;
  state: DraftOpState;
  /** Mã lý do khi STALE (PERSON_MISSING, ANCHOR_MISSING, RELATIONSHIP_EXISTS, DELETE_IMPACT_CHANGED…). */
  reason: string | null;
  message: string | null;
  /** Mọi trường thao tác này đổi (thêm mới: giá trị đề xuất; sửa: lúc soạn, hiện tại, đề xuất). */
  fields: DraftFieldConflict[];
  /** Trong số đó, trường người khác đã đổi sau khi soạn. */
  conflicts: DraftFieldConflict[];
}

/** Thay đổi của một người hoặc quan hệ trong bản nháp. `fields`: các trường đã sửa (MODIFIED). */
export interface DraftItemChange {
  mark: DraftMark;
  fields: string[];
}

/** Đánh dấu bản nháp kèm theo dữ liệu xem ở chế độ bản nháp. Khóa là id người / id quan hệ. */
export interface DraftChanges {
  persons: Record<string, DraftItemChange>;
  relationships: Record<string, DraftItemChange>;
  ops: DraftOpStatus[];
}

export type ChangeSetStatus = "DRAFT" | "PENDING" | "APPLIED";

/** Bản nháp đang mở của một tài khoản (đang soạn hoặc chờ duyệt). */
export interface DraftSummary {
  id: string;
  treeId: string;
  status: ChangeSetStatus;
  author: { id: string; name: string };
  note: string | null;
  submittedAt: string | null;
  /** Lần trưởng họ từ chối gần nhất (bản nháp đã về trạng thái đang soạn). */
  rejection: { by: { id: string; name: string } | null; at: string; reason: string | null } | null;
  createdAt: string;
  updatedAt: string;
  ops: DraftOpStatus[];
  /** Vi phạm quy tắc gia phả khi ghi thử cả bản nháp. Mức Cảnh báo cần xác nhận khi ghi. */
  ruleViolations: RuleViolationView[];
  /** Ghi được (xuất bản hoặc gửi duyệt): có thao tác, không thao tác nào STALE, không vi phạm mức Áp dụng. */
  canSubmit: boolean;
}

export interface DraftResponse {
  draft: DraftSummary | null;
}

/** Bản nháp khác đang chờ duyệt cùng đụng tới người hoặc quan hệ của bản nháp này. */
export interface ChangeRequestOverlap {
  changeSetId: string;
  author: { id: string; name: string };
  /** Nhãn của những người cùng bị sửa ("#12 Nguyễn Văn A"). */
  persons: string[];
}

/** Một yêu cầu chỉnh sửa (bản nháp đã gửi duyệt, hoặc đã được duyệt) ở trang của trưởng họ. */
export interface ChangeRequestSummary {
  id: string;
  status: ChangeSetStatus;
  author: { id: string; name: string };
  note: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  opCount: number;
  /** Nhãn vài thay đổi đầu tiên. */
  preview: string[];
  /** Số thay đổi không còn ghi được, số thay đổi đè lên thay đổi của người khác (tính trên dữ liệu cây). */
  staleCount: number;
  conflictCount: number;
  overlaps: ChangeRequestOverlap[];
}

export interface ChangeRequestListResponse {
  pending: ChangeRequestSummary[];
  /** Gần đây đã duyệt (mới nhất trước). */
  approved: ChangeRequestSummary[];
}

export interface ChangeRequestDetail {
  draft: DraftSummary;
  overlaps: ChangeRequestOverlap[];
}

export type AccessRequestKind = "ACCESS_CHANGE" | "INVITATION";
export type AccessRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

/**
 * Việc phân quyền hoặc mời của tài khoản đang bị bật chế độ duyệt, chờ trưởng họ duyệt. Duyệt
 * thì thực hiện như người gửi tự làm (lời mời lúc đó mới gửi email).
 */
export interface AccessRequestView {
  id: string;
  kind: AccessRequestKind;
  status: AccessRequestStatus;
  requester: { id: string; name: string };
  /** ACCESS_CHANGE: tài khoản được sửa quyền. */
  targetUser: { id: string; name: string; email: string } | null;
  addBranches: LinkedPerson[];
  removeBranches: LinkedPerson[];
  /** Bật (true) hoặc tắt (false) chế độ duyệt của tài khoản được sửa quyền; null nếu không đổi. */
  requiresApproval: boolean | null;
  /** INVITATION: lời mời sẽ gửi khi được duyệt. */
  invitation: {
    email: string;
    person: LinkedPerson | null;
    branchGrants: LinkedPerson[];
    /** Hạn tính từ lúc duyệt. */
    expiresInDays: number;
  } | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: { id: string; name: string } | null;
  decisionNote: string | null;
}

export interface AccessRequestListResponse {
  /** Trưởng họ: mọi yêu cầu đang chờ. Người khác: yêu cầu đang chờ của mình. */
  pending: AccessRequestView[];
  /** Gần đây đã xử lý (mới nhất trước). */
  decided: AccessRequestView[];
}

/** Kết quả khi người gửi đang bị bật chế độ duyệt: chưa làm gì, đã gửi yêu cầu cho trưởng họ. */
export interface AccessRequestCreated {
  requested: true;
  requestId: string;
}

export type CreateInvitationResult = TreeInvitation | AccessRequestCreated;

/**
 * Cây ở chế độ bản nháp: cây hiện tại đã chồng bản nháp. Người và quan hệ sẽ xóa vẫn có trong
 * `nodes`/`edges` (đánh dấu REMOVED trong `changes`). Người mới có id "draft:…" và mã số 0.
 * `readOnly`: đang xem bản nháp của người khác hoặc bản nháp đang chờ duyệt.
 */
export interface DraftGraphResponse extends FamilyTreeGraph {
  draft: DraftSummary | null;
  changes: DraftChanges;
  readOnly: boolean;
}

export interface DraftPersonListResponse extends PersonListResponse {
  draft: DraftSummary | null;
  changes: DraftChanges;
  readOnly: boolean;
}

/** Hồ sơ ở chế độ bản nháp, kèm giá trị gốc của các trường đã sửa. */
export interface DraftPersonDetail extends PersonSidebarDetail {
  draftChange: (DraftItemChange & { original: Record<string, unknown> }) | null;
}

export interface DraftMutationResponse extends DraftResponse {
  /** Id (trong bản nháp) của người hoặc quan hệ vừa thêm. */
  createdId: string | null;
}

/** Hồ sơ của người tạo mới khi nhập. Các trường khác sửa sau ở trang hồ sơ. */
export type ImportPersonProfile = Pick<
  PersonCreateInput,
  "fullName" | "gender" | "birthDate" | "isDeceased" | "deathDate"
> &
  Partial<
    Pick<PersonCreateInput, "birthPlace" | "hometown" | "burialPlace" | "occupation" | "title">
  >;

/**
 * Một người trong lần nhập, `ref` để nối quan hệ trong cùng yêu cầu.
 * Có `existingPersonId`: dùng hồ sơ có sẵn trong gia phả (không sửa hồ sơ đó). Có `profile`: tạo mới.
 */
export type TreeImportPerson =
  | { ref: string; existingPersonId: string; profile?: never }
  | { ref: string; profile: ImportPersonProfile; existingPersonId?: never };

/** PARENT_CHILD: `fromRef` là bố/mẹ, `toRef` là con. SPOUSE: vợ chồng. */
export interface TreeImportRelationship {
  type: PrimitiveRelationshipType;
  fromRef: string;
  toRef: string;
  parentKind?: ParentKind | null;
  birthOrder?: number | null;
  marriageStatus?: MarriageStatus | null;
  marriageOrder?: number | null;
}

/**
 * Body của `POST /trees/{treeId}/import`. Lưu tất cả trong một lần: có lỗi thì không lưu gì.
 * Quy tắc gia phả kiểm tra một lần trên cây sau khi đã thêm đủ (`RULE_WARNINGS` thì gửi lại với
 * `acceptWarnings: true`). Người không phải trưởng họ: mỗi người mới phải nối được vào nhánh mình quản lý.
 */
export interface TreeImportRequest {
  persons: TreeImportPerson[];
  relationships: TreeImportRelationship[];
  acceptWarnings?: boolean;
}

export interface TreeImportResponse {
  /** Người vừa tạo, theo thứ tự trong yêu cầu. */
  created: Array<{ ref: string; id: string; fullName: string }>;
  /** Số hồ sơ có sẵn được dùng. */
  linked: number;
  relationshipsCreated: number;
  /** Quan hệ đã có trong cây (hoặc gửi trùng) nên bỏ qua. */
  relationshipsSkipped: number;
}

export type ChatAboutKind = "person" | "event";

export interface ChatAbout {
  kind: ChatAboutKind;
  id: string;
}

/** Đối tượng đang hỏi về, đã kiểm tra thuộc gia phả. */
export interface ChatAboutView extends ChatAbout {
  /** Họ tên người hoặc tên sự kiện. */
  label: string;
  /** Trang hồ sơ hoặc trang sự kiện. */
  link: string;
}

export type ChatMessageStatus = "done" | "error" | "stopped";
export type ChatFeedbackValue = "up" | "down";

/** Tin nhắn đã lưu của một cuộc trò chuyện. */
export interface ChatStoredMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Câu hỏi luôn là "done". */
  status: ChatMessageStatus;
  /** Câu hỏi có kèm ảnh (ảnh không được lưu). */
  hasImage: boolean;
  /** Tên tệp gửi kèm câu hỏi, null nếu không có (tệp không được lưu). */
  fileName: string | null;
  persons: ChatPersonRef[];
  choices?: ChatChoice[];
  /** Ảnh có mặt người được nhận ra. Ảnh không còn xem được thì không có trong danh sách. */
  photos?: ChatPhotoRef[];
  feedback: ChatFeedbackValue | null;
  createdAt: string;
}

export interface ChatConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

/** `GET /trees/{treeId}/chat/conversations`: mới nhất trước. */
export interface ChatConversationListResponse {
  conversations: ChatConversationSummary[];
}

/** `GET /trees/{treeId}/chat/conversations/{id}`. */
export interface ChatConversationDetail extends ChatConversationSummary {
  messages: ChatStoredMessage[];
}

export interface ChatPersonRef {
  personId: string;
  name: string;
  /** Đường dẫn trang hồ sơ, ví dụ `/trees/{treeId}/persons/{personId}`. */
  link: string;
}

/** Một ảnh có mặt người được nhận ra, hiện dưới câu trả lời của chatbot. */
export interface ChatPhotoRef {
  assetId: string;
  personId: string;
  /** Họ tên người có trong ảnh. */
  name: string;
  /** Ảnh thu nhỏ (hoặc ảnh gốc nếu không có bản thu nhỏ). */
  url: string;
  /** Trang hồ sơ của người đó. */
  link: string;
}

/** Một lựa chọn khi chatbot hỏi lại (hiện thành nút bấm). */
export interface ChatChoice {
  /** Chữ trên nút, ví dụ "Lê Đình Khang (đời 1, sinh 1905)". */
  label: string;
  /** Câu hỏi gửi đi khi bấm nút, tự hiểu được không cần ngữ cảnh. */
  value: string;
}

export type ChatStreamEvent =
  /**
   * Sự kiện đầu tiên: câu hỏi đã được lưu. Cho biết cuộc trò chuyện (mới tạo hoặc đang mở),
   * id của câu hỏi và id sẽ dùng cho câu trả lời (để gửi phản hồi, hỏi lại).
   */
  | {
      type: "start";
      conversationId: string;
      title: string;
      questionId: string;
      answerId: string;
    }
  /** Chatbot đang gọi một tool, `label` để hiện trạng thái ("Đang xác định quan hệ…"). */
  | { type: "tool"; name: string; label: string }
  /** Một đoạn chữ của câu trả lời (markdown, link hồ sơ dạng `[Tên](/trees/…)`). */
  | { type: "delta"; text: string }
  /** Bỏ phần chữ đã stream của vòng này: chatbot quyết định tra cứu thêm. */
  | { type: "discard" }
  /**
   * Kết thúc. `answer` là bản cuối đã kiểm tra link, thay cho phần đã stream.
   * Có `choices` khi chatbot hỏi lại: `answer` là câu hỏi lại, mỗi lựa chọn hiện thành một nút.
   */
  | {
      type: "done";
      answer: string;
      persons: ChatPersonRef[];
      choices?: ChatChoice[];
      /** Ảnh có mặt người chatbot nhận ra trong ảnh gửi kèm (đã kiểm tra quyền xem). */
      photos?: ChatPhotoRef[];
      usage: { rounds: number; inputTokens: number; outputTokens: number };
    }
  | { type: "error"; code: string; message: string };

/**
 * Đồng ý dùng AI của một gia phả (LMS-023, ADR-0008). Chỉ trưởng họ (OWNER) đổi được.
 * Chưa bật thì chatbot và các tính năng AI đọc dữ liệu gia phả trả `403 AI_CONSENT_REQUIRED`.
 */
export interface AiSettings {
  enabled: boolean;
  /** Lúc trưởng họ bật (ISO), null nếu đang tắt. */
  enabledAt: string | null;
  /** false (mặc định): ẩn nghề nghiệp, nơi ở, liên hệ, tiểu sử, ngày sinh cụ thể của người còn sống với AI. */
  shareLivingDetails: boolean;
  /** Người đang xem là trưởng họ, được bật/tắt. */
  canManage: boolean;
}

/** Body của `PUT /trees/{treeId}/chat/settings`. Tắt AI thì xóa luôn embedding của gia phả. */
export interface UpdateAiSettingsRequest {
  enabled: boolean;
  shareLivingDetails?: boolean;
}

export interface ChatContextResponse {
  treeName: string;
  /** Máy chủ đã cấu hình LLM chưa. */
  available: boolean;
  /** Trưởng họ đã đồng ý dùng AI cho gia phả này chưa (LMS-023). */
  ai: AiSettings;
  /** Hồ sơ gắn với tài khoản trong gia phả này ("tôi"), null nếu chưa gắn. */
  me: { personId: string; name: string } | null;
  /**
   * Có khi gọi kèm `?about=person:{id}` hoặc `?about=event:{id}` và đối tượng thuộc gia phả.
   * Khi đó `suggestions` là các câu hỏi về đối tượng này.
   */
  about?: ChatAboutView | null;
  suggestions: string[];
  limits: {
    questionMaxLength: number;
    dailyQuestions: number;
    remainingToday: number;
    /** Thời điểm hạn mức câu hỏi được làm mới (ISO 8601). */
    resetsAt: string;
    /** Dung lượng tối đa của ảnh gửi kèm (byte, sau khi giải mã base64). */
    imageMaxBytes: number;
    dailyImages: number;
    remainingImagesToday: number;
    /** Dung lượng tối đa của tệp PDF gửi kèm (byte). */
    fileMaxBytes: number;
    /** Số ký tự tối đa của chữ đọc từ tệp Word, TXT. */
    fileMaxChars: number;
    /** 0 là máy chủ tắt gửi tệp. */
    dailyFiles: number;
    remainingFilesToday: number;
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

/** Nhóm loại tư liệu trên trang Kho lưu trữ. MEDIA: ảnh và video. */
export type AssetKindGroup = "MEDIA" | "DOCUMENT" | "LINK";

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
  /** `personId`: hồ sơ tài khoản này đã liên kết trong gia phả đang xem. */
  uploadedBy: { id: string; name: string; avatarUrl: string | null; personId: string | null } | null;
  /** Sự kiện chứa tư liệu (EVENT). */
  /** `category`: loại sự kiện, hoặc BIRTH/DEATH với ngày sinh, ngày mất (ảnh mặc định khi chưa có bìa). */
  event: { id: string; title: string; coverUrl: string | null; category: EventCategory | "BIRTH" | "DEATH" } | null;
  /** Hồ sơ chứa tư liệu (PROFILE) trong gia phả đang xem. */
  person: PersonBrief | null;
  /** Album thường chứa tư liệu (chỉ tư liệu của kho, tối đa một album). */
  album: { id: string; name: string } | null;
  /** Sửa tiêu đề, mô tả, ngày. */
  canEdit: boolean;
  canDelete: boolean;
  /** Bật/tắt hiển thị (chỉ chủ hồ sơ). */
  canChangeVisibility: boolean;
}

export type ArchiveSort = "newest" | "oldest";

export interface ArchiveQuery {
  kind?: AssetKindGroup;
  source?: AssetSource;
  /** Album hồ sơ: tư liệu trong hồ sơ người này và trên trang cá nhân của tài khoản đã liên kết. */
  personId?: string;
  /** Album sự kiện: tư liệu tải lên trong sự kiện. */
  eventId?: string;
  /** Album thường. */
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
  kinds: Record<AssetKindGroup, number>;
  /** Album thường. */
  albums: ArchiveAlbum[];
  /** Album sự kiện: mỗi sự kiện có tư liệu là một album. */
  eventAlbums: Array<{
    id: string;
    title: string;
    startAt: string;
    coverUrl: string | null;
    count: number;
  }>;
  /** Album hồ sơ: mỗi người có tư liệu trong hồ sơ là một album. */
  profileAlbums: Array<{
    person: LinkedPerson;
    avatarUrl: string | null;
    gender: Gender;
    isDeceased: boolean;
    coverUrl: string | null;
    count: number;
  }>;
  /** `code`: mã số hồ sơ của người tải lên trong gia phả (khách chưa liên kết thì null). */
  uploaders: Array<{
    id: string;
    name: string;
    avatarUrl: string | null;
    code: number | null;
    count: number;
  }>;
  limits: ArchiveLimits;
}

/** `GET /trees/{treeId}/archive/dates`: ngày của mọi tư liệu khớp bộ lọc, theo thứ tự danh sách. */
export interface ArchiveDatesResponse {
  dates: string[];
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

// ── Quản trị hệ thống (/admin) ─────────────────────────────────────────────
// Quản trị viên chỉ thấy siêu dữ liệu: tên, chủ sở hữu, số lượng, dung lượng.
// Không có nội dung cây, hồ sơ, ảnh hay hội thoại AI trong các kiểu dưới đây.

export type SystemRole = "USER" | "ADMIN";
export type AccountStatus = "ACTIVE" | "SUSPENDED";
export type TreeStatus = "ACTIVE" | "SUSPENDED";

export interface AdminDayCount {
  /** "YYYY-MM-DD" theo UTC. */
  day: string;
  count: number;
}

/** `GET /admin/stats` */
export interface AdminStats {
  users: { total: number; suspended: number; admins: number; newLast30Days: number };
  /**
   * `public`: mọi gia phả công khai (kể cả đang bị khóa). `activePrivate`, `activePublic`: gia phả
   * không bị khóa theo chế độ xem; cộng với `suspended` bằng `total` (biểu đồ tròn theo trạng thái).
   */
  trees: { total: number; public: number; suspended: number; activePrivate: number; activePublic: number };
  persons: number;
  /** Tư liệu của kho lưu trữ, sự kiện và hồ sơ. `bytes` không tính liên kết. */
  assets: { count: number; bytes: number };
  ai: { questionsToday: number; questionsLast30Days: number };
  /** Dung lượng theo loại tư liệu, đủ 4 loại theo thứ tự IMAGE, VIDEO, DOCUMENT, LINK (LINK luôn 0 byte). */
  assetsByKind: Array<{ kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK"; count: number; bytes: number }>;
  /**
   * Câu trả lời của chatbot trong 30 ngày qua. `errorRate`: ERROR / tổng (null khi chưa có câu trả
   * lời). Bị dừng (người dùng bấm dừng) không tính là lỗi.
   */
  aiAnswers: { total: number; errors: number; stopped: number; errorRate: number | null };
  /** Đánh giá câu trả lời trong 30 ngày qua. `upRate`: UP / (UP + DOWN), null khi chưa có đánh giá. */
  aiFeedback: { up: number; down: number; upRate: number | null };
  /** Hàng đợi nhận diện khuôn mặt lúc này (không theo 30 ngày). */
  faceJobs: { pending: number; failed: number };
}

/** Khoảng thời gian của biểu đồ xu hướng: 7 / 30 ngày (theo ngày), 3 tháng (theo tuần), 12 tháng (theo tháng), tất cả (theo năm). */
export type AdminTrendRange = "7d" | "30d" | "3m" | "12m" | "all";

/**
 * `GET /admin/stats/trends?range=` — các biểu đồ theo thời gian, chia cột theo giờ Việt Nam.
 * Mọi mảng cùng độ dài và thứ tự với `buckets` (cũ đến mới).
 */
export interface AdminTrends {
  range: AdminTrendRange;
  unit: "day" | "week" | "month" | "year";
  /** `key`: "YYYY-MM-DD" của đầu cột; `label`: "15/12", "12/2026" hoặc "2026". */
  buckets: Array<{ key: string; label: string }>;
  newUsers: number[];
  newTrees: number[];
  /** Câu trả lời của chatbot theo trạng thái. */
  answers: Array<{ done: number; error: number; stopped: number }>;
  /** Dung lượng tư liệu tải lên (byte). */
  uploadBytes: number[];
}

export interface AdminPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  systemRole: SystemRole;
  status: AccountStatus;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
  emailVerified: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
  /** Số gia phả là trưởng họ. */
  ownedTreeCount: number;
  /** Số gia phả tham gia (kể cả gia phả của mình). */
  membershipCount: number;
  /** Lần đăng nhập hoặc làm mới phiên gần nhất. */
  lastSeenAt: string | null;
}

export interface AdminTree {
  id: string;
  name: string;
  visibility: TreeVisibility;
  status: TreeStatus;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
  updatedAt: string;
  owner: { id: string; name: string; email: string; avatarUrl: string | null };
  personCount: number;
  memberCount: number;
  assetCount: number;
  /** Tổng dung lượng tư liệu của kho và sự kiện (byte). */
  assetBytes: number;
}

/** Lý do bắt buộc cho mọi thao tác của quản trị viên. */
export interface AdminActionInput {
  reason: string;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  /** Gia phả quản trị viên đã xử lý (khóa, mở khóa). Nhật ký hệ thống không gồm nhật ký nội bộ của gia phả. */
  tree: { id: string; name: string } | null;
  actor: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  targetUser: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  /** Chỉ có với hành động của quản trị viên (lý do, tên gia phả). Nhật ký của gia phả không trả. */
  details: Record<string, unknown> | null;
  createdAt: string;
}

// ── Nhận diện khuôn mặt ────────────────────────────────────────────────────

/** Khung mặt theo tỉ lệ 0..1 của ảnh. */
export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Ảnh chứa một khuôn mặt, đủ để vẽ ô mặt cắt (mặt cắt bằng CSS theo `box`). */
export interface FaceImage {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
}

/** Một khuôn mặt (để vẽ ô mặt cắt và mở ảnh chứa nó). */
export interface FaceReviewItem {
  id: string;
  box: FaceBox;
  image: FaceImage;
}

/**
 * Các mặt chưa xác nhận được coi là cùng một người (giống nhau, hoặc cùng được gợi ý một người).
 * Trưởng họ xác nhận cả nhóm một lần.
 */
export interface FaceGroup {
  /** Id mặt đầu tiên, để làm key. */
  id: string;
  faces: FaceReviewItem[];
  /** Người được gợi ý cho cả nhóm; null là chưa đoán được. */
  suggested: LinkedPerson | null;
}

/** Một người đã có mặt được xác nhận, kèm một mặt làm ảnh đại diện. */
export interface FacePersonGroup {
  person: LinkedPerson;
  count: number;
  cover: FaceReviewItem;
}

/** `GET /trees/{treeId}/faces`: mọi người xem được gia phả. */
export interface FaceReviewResponse {
  /** Máy chủ đã cấu hình dịch vụ nhận diện chưa. */
  available: boolean;
  /** Trưởng họ: xác nhận, gán, gỡ được. */
  canManage: boolean;
  /** Chưa xác nhận (có hoặc chưa có gợi ý). */
  groups: FaceGroup[];
  /** Đã xác nhận, theo người. */
  people: FacePersonGroup[];
  /** Các ảnh chứa những mặt trên (`FaceImage.id`), để mở trình xem ảnh. */
  assets: ArchiveAsset[];
}

/** Khuôn mặt đã gắn người trong một ảnh. */
export interface AssetFace {
  id: string;
  box: FaceBox;
  person: PersonBrief;
}

/** `GET /trees/{treeId}/archive/assets/{assetId}/faces`. */
export interface AssetFacesResponse {
  faces: AssetFace[];
}

/** Một ảnh có mặt của một người. */
export interface PersonFacePhoto {
  faceId: string;
  box: FaceBox;
  asset: ArchiveAsset;
}

/** `GET /trees/{treeId}/persons/{personId}/faces`: ảnh có mặt người này, mới trước. */
export interface PersonFacesResponse {
  photos: PersonFacePhoto[];
  /** Trưởng họ gỡ được mặt khỏi người này. */
  canManage: boolean;
}

/** `POST /trees/{treeId}/faces/assign`: gán nhiều mặt (một cụm) cho một người. */
export interface FaceAssignInput {
  faceIds: string[];
  personId: string;
}

export interface FaceAssignResponse {
  assigned: number;
  /** Mặt bỏ qua vì ảnh đó đã có mặt của người này. */
  skipped: number;
}
