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
  isAdmin: boolean;
  settings: UserSettings;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface MeResponse extends AuthUser {
  memberships: unknown[];
}

export interface AccountDeletionStatus {
  method: "PASSWORD" | "EMAIL_CODE";
  isAdmin: boolean;
  ownedTrees: Array<{ id: string; name: string; memberCount: number }>;
  canDelete: boolean;
}

export interface DeleteAccountRequest {
  password?: string;
  code?: string;
}

export interface AccountDeletionCodeResponse {
  message: string;
  expiresInSeconds: number;
  resendInSeconds: number;
}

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
    violations?: RuleViolationView[];
  };
}

export interface TreeRuleSettingsResponse {
  treeName: string;
  canEdit: boolean;
  settings: RuleSettings;
  updatedAt: string | null;
}

export type Gender = "MALE" | "FEMALE" | "OTHER";
export type ParentKind = "BIOLOGICAL" | "ADOPTIVE";
export type MarriageStatus = "UNMARRIED" | "MARRIED" | "SEPARATED" | "DIVORCED";
export type PrimitiveRelationshipType = "PARENT_CHILD" | "SPOUSE";
export type TreeRole = "OWNER" | "MEMBER" | "GUEST";
export type TreeVisibility = "PRIVATE" | "PUBLIC";

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface FamilyTreeSummary {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  originPlace: string | null;
  location: GeoPoint | null;
  personCount: number;
  updatedAt: string;
  createdBy: { id: string; name: string };
  myRole: TreeRole;
  visibility: TreeVisibility;
  myPersonId: string | null;
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  canExport: boolean;
  canDelegate: boolean;
  isSuspended: boolean;
  publicView: boolean;
}

export interface TreePermissions {
  isOwner: boolean;
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  canExport: boolean;
  requiresApproval: boolean;
  canManageTree: boolean;
  structurePersonIds: string[];
  addRelativePersonIds: string[];
  parentEditablePersonIds: string[];
  deletablePersonIds: string[];
  profileEditablePersonIds: string[];
  mappablePersonIds: string[];
  mappedPersonIds: string[];
  mappedHerePersonIds: string[];
  delegablePersonIds: string[];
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
  birthOrder: number | null;
  marriageStatus: MarriageStatus | null;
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
  addressLocation: GeoPoint | null;
  biography: string | null;
  notes: string | null;
  burialPlace: string | null;
  assets: ArchiveAsset[];
  visibleTrees: PersonVisibleTree[];
  parents: PersonParent[];
  partnerFamilies: PartnerFamily[];
  isMapped: boolean;
  mappedToMe: boolean;
  canEditProfile: boolean;
  canDelete: boolean;
  canAddRelatives: boolean;
  canInvite: boolean;
  privateFields: PersonPrivacyField[] | null;
  otherTreeCount: number;
}

export interface PersonListItem {
  id: string;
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
  isDeceased: boolean;
  deathDate: DeathDate | null;
  deathPlace: string | null;
  hometown: string | null;
  occupation: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  addressLocation: GeoPoint | null;
  biography: string | null;
  notes: string | null;
  burialPlace: string | null;
  avatarUrl: string | null;
  avatarPublicId: string | null;
  privateFields: PersonPrivacyField[];
  acceptWarnings: boolean;
}>;

export interface PersonCreateRelation {
  kind: "CHILD" | "SPOUSE" | "PARENT";
  anchorPersonId: string;
  otherParentId?: string | null;
  parentKind?: ParentKind | null;
  birthOrder?: number | null;
  marriageStatus?: MarriageStatus | null;
  marriageOrder?: number | null;
}

export type PersonCreateInput = PersonUpdateInput & {
  fullName: string;
  gender: Gender;
  relation?: PersonCreateRelation | null;
};

export interface PersonVisibilityInput {
  privateFields: PersonPrivacyField[];
}

export interface DeletionImpact {
  disconnected: LinkedPerson[];
  mappedDisconnected: LinkedPerson[];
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
  createdBy: { id: string; name: string; avatarUrl: string | null; code: number | null } | null;
  invitedCount: number;
  acceptedCount: number;
  participants: TimelinePerson[];
  mediaCount: number;
  visualCount: number;
  mediaPreview: Array<{ id: string; url: string; kind: "IMAGE" | "VIDEO" }>;
  filePreview: TimelineFile[];
  reactions: ReactionSummary;
  commentCount: number;
  myInvitationStatus: "PENDING" | "ACCEPTED" | "DECLINED" | null;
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
  counts: Partial<Record<ReactionType, number>>;
  total: number;
  mine: ReactionType | null;
}

export interface ReactionInput {
  type: ReactionType;
}

export interface ReactionListResponse {
  reactions: Array<{ user: TimelinePerson; type: ReactionType; createdAt: string }>;
}

export interface EventCommentAttachment {
  id: string;
  kind: "IMAGE" | "VIDEO" | "DOCUMENT";
  url: string;
  thumbnailUrl: string | null;
  name: string;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
}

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
  parentId: string | null;
  content: string;
  author: TimelinePerson | null;
  createdAt: string;
  reactions: ReactionSummary;
  canDelete: boolean;
}

export interface EventCommentsResponse {
  comments: EventComment[];
  mentionable: TimelinePerson[];
}

export interface EventCommentInput {
  content: string;
  attachments?: EventCommentAttachmentInput[];
  parentId?: string | null;
}

export interface TimelineResponse {
  tree: FamilyTreeSummary;
  entries: TimelineEntry[];
  canCreateEvent: boolean;
}

export interface FamilyEventInput {
  title: string;
  category: EventCategory;
  description?: string | null;
  location?: string | null;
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
  endAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; name: string; email: string } | null;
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
  notifications: AppNotification[];
  unreadCount: number;
}

export interface LinkedPerson {
  id: string;
  fullName: string;
  code: number | null;
}

export interface PersonBrief extends LinkedPerson {
  avatarUrl: string | null;
  gender: Gender;
}

export interface TreeGrant {
  id: string;
  person: LinkedPerson;
  grantedBy: { id: string; name: string } | null;
  createdAt: string;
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
  requiresApproval: boolean;
  canChangeApproval: boolean;
  grants: TreeGrant[];
}

export interface TreeMemberListResponse {
  members: TreeMember[];
}

export interface DelegationResponse {
  myBranches: LinkedPerson[];
  members: TreeMember[];
}

export type InvitationStatus =
  "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "EXPIRED";

export interface TreeInvitation {
  id: string;
  status: InvitationStatus;
  email: string;
  person: LinkedPerson | null;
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
  personId?: string | null;
  expiresInDays?: number;
  branchGrantIds?: string[];
  canCreateEvent?: boolean;
  canContributeArchive?: boolean;
}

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
  alreadyMember: boolean;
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
  actor: { id: string; name: string; code: number | null } | null;
  targetUser: { id: string; name: string; code: number | null } | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogResponse {
  entries: AuditLogEntry[];
}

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
  persons: ProfileLinkedPerson[];
  pendingInvitations: number;
  details: UserProfileDetail;
}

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
  addressLocation: GeoPoint | null;
  biography: string | null;
  notes: string | null;
  burialPlace: string | null;
  avatarUrl: string | null;
}

export interface UserProfileDetail extends Omit<PersonProfileFields, "gender"> {
  gender: Gender | null;
  avatarPublicId: string | null;
  privateFields: PersonPrivacyField[];
  saved: boolean;
}

export interface MyAccountUpdateInput {
  name?: string;
  avatarUrl?: string | null;
}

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

export interface TreeProfile {
  id: string;
  name: string;
  description: string | null;
  originPlace: string | null;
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
  otherGenderCount: number;
  livingCount: number;
  deceasedCount: number;
  coupleCount: number;
  accountCount: number;
  generations: Array<{
    generation: number;
    count: number;
    maleCount: number;
    femaleCount: number;
    otherGenderCount: number;
    livingCount: number;
  }>;
  birthDecades: Array<{ decade: number; count: number }>;
  averageLifespan: { years: number; basedOn: number } | null;
  averageAge: { years: number; basedOn: number } | null;
  oldestLiving: { personId: string; name: string; age: number } | null;
  longestLived: { personId: string; name: string; years: number } | null;
  families: {
    count: number;
    averageChildren: number | null;
    maxChildren: number;
  };
  linkedAccountCount: number;
  ageGroups: Array<{
    from: number;
    maleCount: number;
    femaleCount: number;
    otherGenderCount: number;
  }>;
  childrenDistribution: Array<{ children: number; families: number }>;
}

export interface UpcomingAnniversary {
  personId: string;
  name: string;
  lunarDay: number;
  lunarMonth: number;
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

export interface TreeOverview {
  profile: TreeProfile;
  myRole: TreeRole;
  stats: TreeStats;
  founder: { personId: string; name: string } | null;
  upcomingAnniversaries: UpcomingAnniversary[];
  upcomingEvents: UpcomingEvent[];
  latestBook: { id: string; name: string; createdAt: string } | null;
}

export interface TreeProfileUpdateInput {
  name?: string;
  description?: string | null;
  originPlace?: string | null;
  location?: GeoPoint | null;
  originStory?: string | null;
  clanRules?: string | null;
  coverUrl?: string | null;
  coverPublicId?: string | null;
}

export type BookSection =
  "intro" | "charts" | "entries" | "deaths" | "rules" | "index";

export type BookPaperSize = "A4" | "A3";

export type ChartDirection = "vertical" | "horizontal";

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

export interface BookOverview {
  treeName: string;
  canManage: boolean;
  defaultRoot: { personId: string; name: string } | null;
  generationCount: number;
  availableSections: BookSection[];
  files: BookFile[];
  limits: {
    maxPersons: number;
    minGenerations: number;
    maxGenerations: number;
    nameMaxLength: number;
  };
}

export interface BookFileInput {
  name: string;
  paperSize: BookPaperSize;
  maxGenerations: number;
  chartDirection: ChartDirection;
  includePhotos: boolean;
  sections: BookSection[];
}

export type ChatImageMimeType = "image/jpeg" | "image/png" | "image/webp";

export interface ChatImage {
  mimeType: ChatImageMimeType;
  data: string;
}

export type ChatFileKind = "pdf" | "docx" | "txt";

export type ChatFile =
  | { kind: "pdf"; name: string; data: string }
  | { kind: "docx" | "txt"; name: string; text: string };

export interface ChatRequest {
  question: string;
  conversationId?: string;
  retryOf?: string;
  image?: ChatImage;
  file?: ChatFile;
  about?: ChatAbout;
}

export type AiAssistField =
  | "biography"
  | "notes"
  | "eventDescription"
  | "assetDescription"
  | "treeDescription"
  | "originStory";

export type AiAssistAction = "draft" | "improve" | "shorten" | "proofread" | "custom";

export interface AiAssistRequest {
  field: AiAssistField;
  action: AiAssistAction;
  text: string;
  instruction?: string;
  context?: Record<string, string>;
  person?: { treeId: string; personId: string };
  tree?: { treeId: string };
  event?: { treeId: string; eventId?: string; category?: EventCategory; startAt?: string };
}

export interface AiBranchSummaryRequest {
  personId: string;
  instruction?: string;
}

export interface AiQuotaResponse {
  remainingToday: number;
  dailyQuestions: number;
  resetsAt: string;
}

export interface AiAssistResponse extends AiQuotaResponse {
  text: string;
}

export type AiExtractFileType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export interface AiExtractRequest {
  file: { mimeType: AiExtractFileType; data: string; name?: string };
  hint?: string;
}

export type AiExtractConfidence = "high" | "medium" | "low";

export interface ExtractedDate {
  year: number;
  month: number | null;
  day: number | null;
  calendar: "SOLAR" | "LUNAR";
}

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
  generation: number | null;
  confidence: AiExtractConfidence;
  sourceText: string | null;
  matches: Array<{ personId: string; name: string; born: string | null; link: string }>;
}

export interface ExtractedRelationship {
  type: "PARENT_CHILD" | "SPOUSE";
  fromRef: string;
  toRef: string;
  parentKind: "BIOLOGICAL" | "ADOPTIVE" | null;
  birthOrder: number | null;
  confidence: AiExtractConfidence;
}

export interface AiExtractResponse {
  summary: string;
  persons: ExtractedPerson[];
  relationships: ExtractedRelationship[];
  warnings: string[];
  model: string;
  remainingToday: number;
}

export type TreeChangeKind =
  | "PERSON_CREATED"
  | "PERSON_UPDATED"
  | "PERSON_DELETED"
  | "RELATIONSHIP_CREATED"
  | "RELATIONSHIP_UPDATED"
  | "RELATIONSHIP_DELETED"
  | "ACCOUNT_LINKED"
  | "ACCOUNT_UNLINKED";

export type TreeChangeSource = "DIRECT" | "PUBLISHED" | "APPROVED" | "AI_IMPORT" | "ACCOUNT";

export interface TreeChangeEntry {
  id: string;
  batchId: string;
  kind: TreeChangeKind;
  source: TreeChangeSource;
  entityType: "PERSON" | "RELATIONSHIP";
  entityId: string;
  entityLabel: string;
  personIds: string[];
  actor: { id: string | null; name: string; role: TreeRole; code: number | null };
  approvedBy: { id: string | null; name: string; code: number | null } | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  privateFields: string[];
  names: Record<string, string>;
  details: Record<string, unknown> | null;
  note: string | null;
  createdAt: string;
}

export interface TreeChangeListResponse {
  entries: TreeChangeEntry[];
  nextCursor: string | null;
}

export type DraftOpKind =
  | "PERSON_CREATE"
  | "PERSON_UPDATE"
  | "PERSON_DELETE"
  | "REL_CREATE"
  | "REL_UPDATE"
  | "REL_DELETE";

export type DraftId = `draft:${string}`;

export type DraftMark = "ADDED" | "MODIFIED" | "REMOVED";

export type DraftOpState = "OK" | "SOFT_CONFLICT" | "STALE";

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
  label: string;
  targetId: string | null;
  state: DraftOpState;
  reason: string | null;
  message: string | null;
  fields: DraftFieldConflict[];
  conflicts: DraftFieldConflict[];
}

export interface DraftItemChange {
  mark: DraftMark;
  fields: string[];
}

export interface DraftChanges {
  persons: Record<string, DraftItemChange>;
  relationships: Record<string, DraftItemChange>;
  ops: DraftOpStatus[];
}

export type ChangeSetStatus = "DRAFT" | "PENDING" | "APPLIED";

export interface DraftSummary {
  id: string;
  treeId: string;
  status: ChangeSetStatus;
  author: { id: string; name: string };
  note: string | null;
  submittedAt: string | null;
  rejection: { by: { id: string; name: string } | null; at: string; reason: string | null } | null;
  createdAt: string;
  updatedAt: string;
  ops: DraftOpStatus[];
  ruleViolations: RuleViolationView[];
  canSubmit: boolean;
}

export interface DraftResponse {
  draft: DraftSummary | null;
}

export interface ChangeRequestOverlap {
  changeSetId: string;
  author: { id: string; name: string };
  persons: string[];
}

export interface ChangeRequestSummary {
  id: string;
  status: ChangeSetStatus;
  author: { id: string; name: string };
  note: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  opCount: number;
  preview: string[];
  staleCount: number;
  conflictCount: number;
  overlaps: ChangeRequestOverlap[];
}

export interface ChangeRequestListResponse {
  pending: ChangeRequestSummary[];
  approved: ChangeRequestSummary[];
}

export interface ChangeRequestDetail {
  draft: DraftSummary;
  overlaps: ChangeRequestOverlap[];
}

export type AccessRequestKind = "ACCESS_CHANGE" | "INVITATION";
export type AccessRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export interface AccessRequestView {
  id: string;
  kind: AccessRequestKind;
  status: AccessRequestStatus;
  requester: { id: string; name: string };
  targetUser: { id: string; name: string; email: string } | null;
  addBranches: LinkedPerson[];
  removeBranches: LinkedPerson[];
  requiresApproval: boolean | null;
  invitation: {
    email: string;
    person: LinkedPerson | null;
    branchGrants: LinkedPerson[];
    expiresInDays: number;
  } | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: { id: string; name: string } | null;
  decisionNote: string | null;
}

export interface AccessRequestListResponse {
  pending: AccessRequestView[];
  decided: AccessRequestView[];
}

export interface AccessRequestCreated {
  requested: true;
  requestId: string;
}

export type CreateInvitationResult = TreeInvitation | AccessRequestCreated;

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

export interface DraftPersonDetail extends PersonSidebarDetail {
  draftChange: (DraftItemChange & { original: Record<string, unknown> }) | null;
}

export interface DraftMutationResponse extends DraftResponse {
  createdId: string | null;
}

export type ImportPersonProfile = Pick<
  PersonCreateInput,
  "fullName" | "gender" | "birthDate" | "isDeceased" | "deathDate"
> &
  Partial<
    Pick<PersonCreateInput, "birthPlace" | "hometown" | "burialPlace" | "occupation" | "title">
  >;

export type TreeImportPerson =
  | { ref: string; existingPersonId: string; profile?: never }
  | { ref: string; profile: ImportPersonProfile; existingPersonId?: never };

export interface TreeImportRelationship {
  type: PrimitiveRelationshipType;
  fromRef: string;
  toRef: string;
  parentKind?: ParentKind | null;
  birthOrder?: number | null;
  marriageStatus?: MarriageStatus | null;
  marriageOrder?: number | null;
}

export interface TreeImportRequest {
  persons: TreeImportPerson[];
  relationships: TreeImportRelationship[];
  acceptWarnings?: boolean;
}

export interface TreeImportResponse {
  created: Array<{ ref: string; id: string; fullName: string }>;
  linked: number;
  relationshipsCreated: number;
  relationshipsSkipped: number;
}

export type ChatAboutKind = "person" | "event";

export interface ChatAbout {
  kind: ChatAboutKind;
  id: string;
}

export interface ChatAboutView extends ChatAbout {
  label: string;
  link: string;
}

export type ChatMessageStatus = "done" | "error" | "stopped";
export type ChatFeedbackValue = "up" | "down";

export interface ChatStoredMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  status: ChatMessageStatus;
  hasImage: boolean;
  fileName: string | null;
  persons: ChatPersonRef[];
  choices?: ChatChoice[];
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

export interface ChatConversationListResponse {
  conversations: ChatConversationSummary[];
}

export interface ChatConversationDetail extends ChatConversationSummary {
  messages: ChatStoredMessage[];
}

export interface ChatPersonRef {
  personId: string;
  name: string;
  link: string;
}

export interface ChatPhotoRef {
  assetId: string;
  personId: string;
  name: string;
  url: string;
  link: string;
}

export interface ChatChoice {
  label: string;
  value: string;
}

export type ChatStreamEvent =
  | {
      type: "start";
      conversationId: string;
      title: string;
      questionId: string;
      answerId: string;
    }
  | { type: "tool"; name: string; label: string }
  | { type: "delta"; text: string }
  | { type: "discard" }
  | {
      type: "done";
      answer: string;
      persons: ChatPersonRef[];
      choices?: ChatChoice[];
      photos?: ChatPhotoRef[];
      usage: { rounds: number; inputTokens: number; outputTokens: number };
    }
  | { type: "error"; code: string; message: string };

export interface ChatContextResponse {
  treeName: string;
  available: boolean;
  me: { personId: string; name: string } | null;
  about?: ChatAboutView | null;
  suggestions: string[];
  limits: {
    questionMaxLength: number;
    dailyQuestions: number;
    remainingToday: number;
    resetsAt: string;
    imageMaxBytes: number;
    dailyImages: number;
    remainingImagesToday: number;
    fileMaxBytes: number;
    fileMaxChars: number;
    dailyFiles: number;
    remainingFilesToday: number;
  };
}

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
  overrides: KinshipOverrides;
  maxRules: number;
}

export interface KinshipRuleInput {
  name: string;
  overrides: KinshipOverrides;
}

export type KinshipRuleUpdateInput = Partial<KinshipRuleInput>;

export type AssetKind = "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK";

export type AssetKindGroup = "MEDIA" | "DOCUMENT" | "LINK";

export type AssetSource = "ARCHIVE" | "EVENT" | "PROFILE";

export interface ArchiveAsset {
  id: string;
  kind: AssetKind;
  source: AssetSource;
  title: string | null;
  description: string | null;
  url: string | null;
  thumbnailUrl: string | null;
  contentPath: string | null;
  mimeType: string | null;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  takenAt: string | null;
  date: string;
  createdAt: string;
  isVisible: boolean;
  link: { host: string; siteName: string | null; imageUrl: string | null } | null;
  uploadedBy: { id: string; name: string; avatarUrl: string | null; personId: string | null } | null;
  event: { id: string; title: string; coverUrl: string | null; category: EventCategory | "BIRTH" | "DEATH" } | null;
  person: PersonBrief | null;
  album: { id: string; name: string } | null;
  canEdit: boolean;
  canDelete: boolean;
  canChangeVisibility: boolean;
}

export type ArchiveSort = "newest" | "oldest";

export interface ArchiveQuery {
  kind?: AssetKindGroup;
  source?: AssetSource;
  personId?: string;
  eventId?: string;
  albumId?: string;
  uploadedById?: string;
  from?: string;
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

export interface ArchiveSummary {
  treeName: string;
  isOwner: boolean;
  canContribute: boolean;
  total: number;
  kinds: Record<AssetKindGroup, number>;
  albums: ArchiveAlbum[];
  eventAlbums: Array<{
    id: string;
    title: string;
    startAt: string;
    coverUrl: string | null;
    count: number;
  }>;
  profileAlbums: Array<{
    person: LinkedPerson;
    avatarUrl: string | null;
    gender: Gender;
    isDeceased: boolean;
    coverUrl: string | null;
    count: number;
  }>;
  uploaders: Array<{
    id: string;
    name: string;
    avatarUrl: string | null;
    code: number | null;
    count: number;
  }>;
  limits: ArchiveLimits;
}

export interface ArchiveDatesResponse {
  dates: string[];
}

export interface AssetUploadSignature extends CloudinarySignature {
  resourceType: "image" | "video";
  allowedFormats: string;
}

export interface AssetMetaInput {
  title?: string | null;
  description?: string | null;
  takenAt?: string | null;
  albumId?: string | null;
  isVisible?: boolean;
}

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

export interface MyAssetsResponse {
  assets: ArchiveAsset[];
  visibleInTrees: Array<{ id: string; name: string }>;
  limits: ArchiveLimits;
}

export type SystemRole = "USER" | "ADMIN";
export type AccountStatus = "ACTIVE" | "SUSPENDED";
export type TreeStatus = "ACTIVE" | "SUSPENDED";

export interface AdminDayCount {
  day: string;
  count: number;
}

export interface AdminStats {
  users: { total: number; suspended: number; admins: number; newLast30Days: number };
  trees: { total: number; public: number; suspended: number; activePrivate: number; activePublic: number };
  persons: number;
  assets: { count: number; bytes: number };
  ai: { questionsToday: number; questionsLast30Days: number };
  assetsByKind: Array<{ kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK"; count: number; bytes: number }>;
  aiAnswers: { total: number; errors: number; stopped: number; errorRate: number | null };
  aiFeedback: { up: number; down: number; upRate: number | null };
  faceJobs: { pending: number; failed: number };
}

export type AdminTrendRange = "7d" | "30d" | "3m" | "12m" | "all";

export interface AdminTrends {
  range: AdminTrendRange;
  unit: "day" | "week" | "month" | "year";
  buckets: Array<{ key: string; label: string }>;
  newUsers: number[];
  newTrees: number[];
  answers: Array<{ done: number; error: number; stopped: number }>;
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
  ownedTreeCount: number;
  membershipCount: number;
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
  assetBytes: number;
}

export interface AdminActionInput {
  reason: string;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  tree: { id: string; name: string } | null;
  actor: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  targetUser: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FaceImage {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
}

export interface FaceReviewItem {
  id: string;
  box: FaceBox;
  image: FaceImage;
}

export interface FaceGroup {
  id: string;
  faces: FaceReviewItem[];
  suggested: LinkedPerson | null;
}

export interface FacePersonGroup {
  person: LinkedPerson;
  count: number;
  cover: FaceReviewItem;
}

export interface FaceReviewResponse {
  available: boolean;
  canManage: boolean;
  groups: FaceGroup[];
  people: FacePersonGroup[];
  assets: ArchiveAsset[];
}

export interface AssetFace {
  id: string;
  box: FaceBox;
  person: PersonBrief;
}

export interface AssetFacesResponse {
  faces: AssetFace[];
}

export interface PersonFacePhoto {
  faceId: string;
  box: FaceBox;
  asset: ArchiveAsset;
}

export interface PersonFacesResponse {
  photos: PersonFacePhoto[];
  canManage: boolean;
}

export interface FaceAssignInput {
  faceIds: string[];
  personId: string;
}

export interface FaceAssignResponse {
  assigned: number;
  skipped: number;
}
