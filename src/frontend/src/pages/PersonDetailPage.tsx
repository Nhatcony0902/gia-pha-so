import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  FamilyTreeGraph,
  HideablePersonField,
  PersonCreateInput,
  PersonCreateRelation,
  PersonSidebarDetail,
  PersonUpdateInput,
} from "@family-tree/shared-types";
import {
  ArrowLeft,
  Baby,
  Calendar,
  CalendarDays,
  CalendarRange,
  Camera,
  ChevronRight,
  CircleDot,
  CircleHelp,
  Edit3,
  Eye,
  EyeOff,
  Flower2,
  Heart,
  HeartPulse,
  Link2,
  Mars,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
  UsersRound,
  Venus,
  X,
} from "lucide-react";
import { Select } from "../components/ui/Select";
import { PersonPicker } from "../components/ui/PersonPicker";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import {
  addPersonImage,
  createPerson,
  deletePersonImage,
  getPersonDetail,
  getPersonLinkCandidates,
  getTreeGraph,
  linkPerson,
  updatePerson,
  uploadPersonImage,
} from "../features/family-tree/api";
import { capitalize } from "@family-tree/shared-types/kinship";
import { KinshipBadge, PersonSidebar } from "../features/family-tree/PersonSidebar";
import { useDeletion } from "../features/family-tree/useDeletion";
import { permissionSets } from "../features/family-tree/permissions";
import {
  relativeRoleLabel,
  useKinshipTerms,
  useMyKinship,
} from "../features/kinship/useKinship";
import { personLabel } from "../lib/person-label";
import {
  fieldVisibilityKey,
  hideableFieldLabel,
  SENSITIVE_FIELDS,
} from "../features/sharing/person-fields";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
  formTextareaClass,
  surfaceCardClass,
} from "../lib/ui-classes";

type Field = {
  key: keyof PersonUpdateInput;
  label: string;
  type?:
    | "date"
    | "textarea"
    | "gender"
    | "precision"
    | "boolean"
    | "aliases"
    | "json"
    | "number"
    | "leap";
  span?: boolean;
  min?: number;
  max?: number;
  hint?: string;
};
const sections: Array<{ title: string; fields: Field[] }> = [
  {
    title: "Thông tin định danh",
    fields: [
      { key: "fullName", label: "Họ và tên" },
      { key: "preferredName", label: "Tên thường gọi" },
      { key: "title", label: "Danh xưng / học hàm" },
      { key: "maidenName", label: "Tên trước hôn nhân" },
      {
        key: "aliases",
        label: "Tên khác (phân cách bằng dấu phẩy)",
        type: "aliases",
        span: true,
      },
      { key: "gender", label: "Giới tính", type: "gender" },
      { key: "identificationCode", label: "Mã định danh" },
      { key: "bloodType", label: "Nhóm máu" },
    ],
  },
  {
    title: "Sinh – mất",
    fields: [
      { key: "birthDate", label: "Ngày sinh", type: "date" },
      {
        key: "birthDatePrecision",
        label: "Độ chính xác ngày sinh",
        type: "precision",
      },
      { key: "birthPlace", label: "Nơi sinh" },
      { key: "isDeceased", label: "Đã mất", type: "boolean" },
      { key: "deathDate", label: "Ngày mất", type: "date" },
      {
        key: "deathDatePrecision",
        label: "Độ chính xác ngày mất",
        type: "precision",
      },
      { key: "deathPlace", label: "Nơi mất" },
      { key: "burialPlace", label: "Nơi an táng" },
      {
        key: "deathLunarDay",
        label: "Ngày giỗ âm lịch – ngày",
        type: "number",
        min: 1,
        max: 30,
        hint: "Để trống thì tự tính từ ngày mất",
      },
      {
        key: "deathLunarMonth",
        label: "Ngày giỗ âm lịch – tháng",
        type: "number",
        min: 1,
        max: 12,
      },
      { key: "deathLunarLeap", label: "Mất vào tháng nhuận", type: "leap" },
    ],
  },
  {
    title: "Quê quán và nơi cư trú",
    fields: [
      { key: "hometown", label: "Quê quán" },
      { key: "currentResidence", label: "Nơi ở hiện tại" },
      { key: "address", label: "Địa chỉ", span: true },
      { key: "nationality", label: "Quốc tịch" },
      { key: "ethnicity", label: "Dân tộc" },
      { key: "religion", label: "Tôn giáo" },
    ],
  },
  {
    title: "Học tập và công việc",
    fields: [
      { key: "occupation", label: "Nghề nghiệp" },
      { key: "employer", label: "Nơi công tác" },
      { key: "education", label: "Học vấn", type: "textarea", span: true },
    ],
  },
  {
    title: "Liên hệ",
    fields: [
      { key: "phone", label: "Số điện thoại" },
      { key: "email", label: "Email" },
      {
        key: "socialLinks",
        label: "Liên kết mạng xã hội (JSON)",
        type: "json",
        span: true,
      },
    ],
  },
  {
    title: "Tiểu sử và ghi chú",
    fields: [
      { key: "biography", label: "Tiểu sử", type: "textarea", span: true },
      { key: "notes", label: "Ghi chú", type: "textarea", span: true },
    ],
  },
];

const toForm = (person: PersonSidebarDetail): Record<string, unknown> => ({
  ...person,
  birthDate: person.birthDate?.slice(0, 10) ?? "",
  deathDate: person.deathDate?.slice(0, 10) ?? "",
  aliases: person.aliases.join(", "),
  socialLinks: person.socialLinks
    ? JSON.stringify(person.socialLinks, null, 2)
    : "",
});

const emptyForm: Record<string, unknown> = {
  fullName: "",
  gender: "UNKNOWN",
  isDeceased: false,
  deathLunarLeap: false,
  aliases: "",
  socialLinks: "",
  hiddenFields: [...SENSITIVE_FIELDS],
};

const toPayload = (form: Record<string, unknown>): PersonUpdateInput => {
  let socialLinks: Record<string, string> | null = null;
  if (String(form.socialLinks ?? "").trim())
    socialLinks = JSON.parse(String(form.socialLinks));
  const payload: PersonUpdateInput = {};
  for (const section of sections)
    for (const field of section.fields) {
      const value = form[field.key];
      if (field.type === "aliases")
        payload.aliases = String(value ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      else if (field.type === "json") payload.socialLinks = socialLinks;
      else if (field.type === "number")
        (payload as Record<string, unknown>)[field.key] =
          value === "" || value === null || value === undefined
            ? null
            : Number(value);
      else if (field.type === "leap") payload.deathLunarLeap = Boolean(value);
      else if (field.type === "date")
        (payload as Record<string, unknown>)[field.key] = value
          ? new Date(`${value}T00:00:00.000Z`).toISOString()
          : null;
      else
        (payload as Record<string, unknown>)[field.key] =
          value === "" ? null : value;
    }
  payload.avatarUrl = (form.avatarUrl as string) || null;
  payload.avatarPublicId = (form.avatarPublicId as string) || null;
  if (Array.isArray(form.hiddenFields))
    payload.hiddenFields = form.hiddenFields as HideablePersonField[];
  return payload;
};

type RelationKind = "CHILD" | "SPOUSE" | "PARENT";

/** Tên trường kèm nút ẩn/hiện cho người sửa được hồ sơ. */
function FieldLabel({
  field,
  hiddenFields,
  editing,
  onToggle,
}: {
  field: Field;
  hiddenFields: HideablePersonField[] | null;
  editing: boolean;
  onToggle: (key: HideablePersonField) => void;
}) {
  const key = fieldVisibilityKey[field.key];
  const hidden = Boolean(key && hiddenFields?.includes(key));
  return (
    <span className="order-first flex items-center justify-between gap-2">
      <span>
        {field.label}
        {field.key === "fullName" && " *"}
      </span>
      {key && hiddenFields && (
        <button
          type="button"
          disabled={!editing}
          onClick={(event) => {
            event.preventDefault();
            onToggle(key);
          }}
          title={
            hidden
              ? "Đang ẩn: chỉ người sửa được hồ sơ thấy. Bấm để hiện."
              : "Đang hiện cho mọi thành viên. Bấm để ẩn."
          }
          className={`inline-flex cursor-pointer items-center gap-1 rounded-full border-0 px-2 py-0.5 text-xs font-semibold disabled:cursor-default ${hidden ? "bg-[#fff1df] text-[#8a5a1c]" : "bg-[#e6efe9] text-accent-deep"}`}
        >
          {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
          {hidden ? "Ẩn" : "Hiện"}
        </button>
      )}
    </span>
  );
}

export function PersonDetailPage() {
  const { treeId = "", personId = "" } = useParams();
  const isCreating = personId === "new";
  const navigate = useNavigate();
  const [pageSearchParams] = useSearchParams();
  const client = useQueryClient();
  const notice = useNotifications();
  const creationMode =
    pageSearchParams.get("mode") === "existing" ? "existing" : "new";
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>(
    [],
  );
  const [candidateSidebar, setCandidateSidebar] = useState<{
    treeId: string;
    personId: string;
  } | null>(null);
  const [candidateSearch, setCandidateSearch] = useState("");
  const query = useQuery({
    queryKey: ["person", treeId, personId],
    queryFn: () => getPersonDetail(treeId, personId),
    enabled: Boolean(treeId && personId && !isCreating),
  });
  const creationTree = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    // Khi xem hồ sơ cũng cần cây để tính "bạn gọi người này là…".
    enabled: Boolean(treeId),
  });
  const terms = useKinshipTerms();
  const myKinship = useMyKinship(creationTree.data);
  const linkCandidates = useQuery({
    queryKey: ["person-link-candidates", treeId],
    queryFn: () => getPersonLinkCandidates(treeId),
    enabled: Boolean(treeId && isCreating && creationMode === "existing"),
  });
  const candidateDetail = useQuery({
    queryKey: ["person", candidateSidebar?.treeId, candidateSidebar?.personId],
    queryFn: () =>
      getPersonDetail(candidateSidebar!.treeId, candidateSidebar!.personId),
    enabled: Boolean(candidateSidebar),
  });
  const [editing, setEditing] = useState(isCreating);
  const [relation, setRelation] = useState<{
    kind: RelationKind;
    anchorPersonId: string;
    otherParentId: string;
  }>(() => {
    const kind = pageSearchParams.get("relation");
    return {
      kind: kind === "SPOUSE" || kind === "PARENT" ? kind : "CHILD",
      anchorPersonId: pageSearchParams.get("anchor") ?? "",
      otherParentId: "",
    };
  });
  const deletion = useDeletion(treeId, () =>
    navigate(`/trees/${treeId}/members`),
  );
  const [form, setForm] = useState<Record<string, unknown>>(() =>
    isCreating ? { ...emptyForm } : {},
  );
  const [uploading, setUploading] = useState(false);
  const [pendingAvatar, setPendingAvatar] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);
  const [pendingImages, setPendingImages] = useState<
    Array<{ file: File; previewUrl: string }>
  >([]);
  const pendingImageUrls = useRef<string[]>([]);
  useEffect(
    () => () => {
      pendingImageUrls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );
  useEffect(() => {
    if (query.data) setForm(toForm(query.data));
  }, [query.data]);
  const save = useMutation({
    mutationFn: async () => {
      const payload = toPayload(form);
      if (isCreating) {
        const fullName = String(payload.fullName ?? "").trim();
        if (!fullName)
          throw new Error("Họ và tên thành viên không được để trống");
        const createRelation: PersonCreateRelation | null =
          relation.anchorPersonId
            ? {
                kind: relation.kind,
                anchorPersonId: relation.anchorPersonId,
                otherParentId:
                  relation.kind === "CHILD"
                    ? relation.otherParentId || null
                    : null,
              }
            : null;
        if (!createRelation && !creationPermissions?.isOwner)
          throw new Error("Hãy chọn người thân để gắn thành viên mới vào cây");
        return createPerson(treeId, {
          ...payload,
          fullName,
          relation: createRelation,
        } satisfies PersonCreateInput);
      }
      return updatePerson(treeId, personId, payload);
    },
    onSuccess: async (person) => {
      setEditing(false);
      let savedPerson = person;
      let avatarUploadFailed = false;
      let failedImageCount = 0;
      if (isCreating && pendingAvatar) {
        try {
          const avatar = await uploadPersonImage(
            treeId,
            person.id,
            pendingAvatar.file,
          );
          savedPerson = await updatePerson(treeId, person.id, {
            avatarUrl: avatar.secure_url,
            avatarPublicId: avatar.public_id,
          });
        } catch {
          avatarUploadFailed = true;
        }
      }
      client.setQueryData(["person", treeId, person.id], savedPerson);
      if (isCreating && pendingImages.length) {
        for (const [index, pendingImage] of pendingImages.entries()) {
          try {
            const image = await uploadPersonImage(
              treeId,
              person.id,
              pendingImage.file,
            );
            await addPersonImage(treeId, person.id, {
              url: image.secure_url,
              publicId: image.public_id,
              caption: null,
              takenAt: null,
              width: image.width,
              height: image.height,
              format: image.format,
              bytes: image.bytes,
              sortOrder: index,
            });
          } catch {
            failedImageCount += 1;
          }
        }
        await client.invalidateQueries({
          queryKey: ["person", treeId, person.id],
        });
        pendingImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
        const galleryPreviewUrls = new Set(
          pendingImages.map((image) => image.previewUrl),
        );
        pendingImageUrls.current = pendingImageUrls.current.filter(
          (url) => !galleryPreviewUrls.has(url),
        );
        setPendingImages([]);
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: ["trees"] }),
        client.invalidateQueries({ queryKey: ["tree-persons", treeId] }),
        client.invalidateQueries({ queryKey: ["tree-graph", treeId] }),
      ]);
      if (isCreating) {
        if (pendingAvatar) {
          URL.revokeObjectURL(pendingAvatar.previewUrl);
          pendingImageUrls.current = pendingImageUrls.current.filter(
            (url) => url !== pendingAvatar.previewUrl,
          );
          setPendingAvatar(null);
        }
        navigate(`/trees/${treeId}/persons/${person.id}`, { replace: true });
        if (avatarUploadFailed || failedImageCount)
          notice.alert(
            "Một số ảnh chưa được tải lên",
            [
              avatarUploadFailed ? "Ảnh đại diện" : "",
              failedImageCount ? `${failedImageCount} ảnh thư viện` : "",
            ]
              .filter(Boolean)
              .join(" và ") +
              " tải lên không thành công. Bạn có thể thử lại trong trang chi tiết.",
          );
      }
      notice.toast(
        isCreating ? "Đã thêm thành viên" : "Đã lưu thông tin thành viên",
        "success",
      );
    },
    onError: (error) =>
      notice.alert(
        "Không thể lưu",
        error instanceof Error ? error.message : "Dữ liệu chưa hợp lệ",
      ),
  });
  const linkExistingPerson = useMutation({
    mutationFn: async () => {
      const results = await Promise.allSettled(
        selectedCandidateIds.map((candidateId) =>
          linkPerson(treeId, candidateId),
        ),
      );
      const linked = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      const failed = results.filter((result) => result.status === "rejected");
      if (!linked.length) {
        const reason = failed[0]?.reason;
        throw reason instanceof Error
          ? reason
          : new Error("Không thể thêm các thành viên đã chọn");
      }
      return {
        linked,
        failedCount: failed.length,
        requestedCount: results.length,
      };
    },
    onSuccess: async ({ linked, failedCount, requestedCount }) => {
      linked.forEach((person) =>
        client.setQueryData(["person", treeId, person.id], person),
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: ["trees"] }),
        client.invalidateQueries({ queryKey: ["tree-persons", treeId] }),
        client.invalidateQueries({ queryKey: ["tree-graph", treeId] }),
        client.invalidateQueries({
          queryKey: ["person-link-candidates", treeId],
        }),
      ]);
      setSelectedCandidateIds([]);
      if (requestedCount === 1 && failedCount === 0)
        navigate(`/trees/${treeId}/persons/${linked[0]!.id}`, {
          replace: true,
        });
      else navigate(`/trees/${treeId}/members`, { replace: true });
      notice.toast(`Đã thêm ${linked.length} thành viên`, "success");
      if (failedCount)
        notice.alert(
          "Một số thành viên chưa được thêm",
          `${failedCount} thành viên liên kết không thành công. Vui lòng thử lại.`,
        );
    },
    onError: (error) =>
      notice.alert(
        "Không thể thêm thành viên",
        error instanceof Error ? error.message : "Vui lòng thử lại",
      ),
  });
  const creationPermissions = creationTree.data?.permissions;
  const treeVisibility =
    creationTree.data?.tree.visibility ??
    query.data?.visibleTrees.find((tree) => tree.id === treeId)?.visibility;
  /** Ẩn/hiện một trường. Hiện trường nhạy cảm thì cảnh báo trước. */
  const toggleHidden = async (key: HideablePersonField) => {
    const current = Array.isArray(form.hiddenFields)
      ? (form.hiddenFields as HideablePersonField[])
      : [];
    const hidden = current.includes(key);
    if (hidden && SENSITIVE_FIELDS.includes(key)) {
      const accepted = await notice.confirm(
        `Hiện ${hideableFieldLabel[key].toLowerCase()}?`,
        `Thông tin này sẽ hiển thị cho mọi thành viên của gia phả${
          treeVisibility === "PUBLIC"
            ? ". Gia phả đang công khai nên người chưa đăng nhập cũng sẽ thấy"
            : ""
        }.`,
      );
      if (!accepted) return;
    }
    setForm((value) => ({
      ...value,
      hiddenFields: hidden
        ? current.filter((item) => item !== key)
        : [...current, key],
    }));
  };
  const upload = async (file: File, avatar: boolean) => {
    setUploading(true);
    try {
      const image = await uploadPersonImage(treeId, personId, file);
      if (avatar) {
        setForm((current) => ({
          ...current,
          avatarUrl: image.secure_url,
          avatarPublicId: image.public_id,
        }));
        setEditing(true);
      } else {
        await addPersonImage(treeId, personId, {
          url: image.secure_url,
          publicId: image.public_id,
          caption: null,
          takenAt: null,
          width: image.width,
          height: image.height,
          format: image.format,
          bytes: image.bytes,
          sortOrder: query.data?.images.length ?? 0,
        });
        await client.invalidateQueries({
          queryKey: ["person", treeId, personId],
        });
      }
      notice.toast(
        avatar ? "Ảnh đại diện đã sẵn sàng, hãy bấm Lưu" : "Đã thêm ảnh",
        "success",
      );
    } catch (error) {
      notice.alert(
        "Không thể tải ảnh",
        error instanceof Error ? error.message : "Vui lòng thử lại",
      );
    } finally {
      setUploading(false);
    }
  };
  const candidateKeyword = candidateSearch.trim().toLocaleLowerCase("vi");
  const candidateGroupsByTree = new Map<
    string,
    {
      tree: { id: string; name: string };
      persons: NonNullable<typeof linkCandidates.data>["persons"];
    }
  >();
  for (const candidate of linkCandidates.data?.persons ?? []) {
    for (const sourceTree of candidate.sourceTrees) {
      const matches = [
        candidate.fullName,
        candidate.preferredName,
        sourceTree.name,
      ].some((value) =>
        value?.toLocaleLowerCase("vi").includes(candidateKeyword),
      );
      if (candidateKeyword && !matches) continue;
      const group = candidateGroupsByTree.get(sourceTree.id) ?? {
        tree: sourceTree,
        persons: [],
      };
      group.persons.push(candidate);
      candidateGroupsByTree.set(sourceTree.id, group);
    }
  }
  const candidateGroups = [...candidateGroupsByTree.values()].sort((a, b) =>
    a.tree.name.localeCompare(b.tree.name, "vi"),
  );
  if (isCreating)
    return (
      <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
        <div
          className={`mx-auto w-full transition-[padding-right] duration-250 ${creationMode === "existing" && candidateSidebar ? "min-[801px]:pr-92" : ""}`}
        >
          <PageBreadcrumbBar
            items={[
              {
                label: creationTree.data?.tree.name ?? "Gia phả",
                to: `/trees/${treeId}/overview`,
              },
              { label: "Thành viên", to: `/trees/${treeId}/members` },
              { label: "Thêm thành viên" },
            ]}
            headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-5 md:-mx-8"
          />
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <Link
              to={`/trees/${treeId}/members`}
              className="flex items-center gap-2 text-[#805824] no-underline"
            >
              <ArrowLeft size={18} /> Trở lại danh sách thành viên
            </Link>
            <div className="flex gap-2">
              <Link
                to={`/trees/${treeId}/members`}
                className={`${compactSecondaryButtonClass} no-underline`}
              >
                <X size={16} /> Hủy
              </Link>
              <button
                type="button"
                className={compactPrimaryButtonClass}
                disabled={
                  creationMode === "new"
                    ? save.isPending || !String(form.fullName ?? "").trim()
                    : linkExistingPerson.isPending ||
                      !selectedCandidateIds.length
                }
                onClick={() =>
                  creationMode === "new"
                    ? save.mutate()
                    : linkExistingPerson.mutate()
                }
              >
                {creationMode === "new" ? (
                  <Save size={16} />
                ) : (
                  <Link2 size={16} />
                )}
                {save.isPending || linkExistingPerson.isPending
                  ? "Đang thêm…"
                  : creationMode === "new"
                    ? "Tạo thành viên"
                    : selectedCandidateIds.length
                      ? `Thêm ${selectedCandidateIds.length} thành viên`
                      : "Thêm vào gia phả"}
              </button>
            </div>
          </div>
          {creationMode === "existing" ? (
            <div className="relative min-h-[34rem]">
              <section className={`${surfaceCardClass} p-5`}>
                <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h1 className="m-0 font-display text-2xl">
                      Chọn thành viên từ gia phả khác
                    </h1>
                    <p className="mt-1 mb-0 text-sm text-ink-subtle">
                      Chỉ hiển thị thành viên chưa có trong gia phả đang xử lý.
                    </p>
                    {selectedCandidateIds.length > 0 && (
                      <button
                        type="button"
                        className="mt-2 cursor-pointer border-0 bg-transparent p-0 text-xs font-bold text-accent-deep"
                        onClick={() => setSelectedCandidateIds([])}
                      >
                        Đã chọn {selectedCandidateIds.length} · Bỏ chọn tất cả
                      </button>
                    )}
                  </div>
                  <label className="relative min-w-64 flex-1 sm:max-w-sm">
                    <span className="sr-only">Tìm thành viên</span>
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle"
                    />
                    <input
                      type="search"
                      className={`${formInputClass} pl-10`}
                      placeholder="Tìm theo tên hoặc gia phả…"
                      value={candidateSearch}
                      onChange={(event) =>
                        setCandidateSearch(event.target.value)
                      }
                    />
                  </label>
                </div>
                {linkCandidates.isLoading ? (
                  <p className="py-10 text-center text-ink-subtle">
                    Đang tải thành viên từ các gia phả khác…
                  </p>
                ) : linkCandidates.isError ? (
                  <div className="py-10 text-center">
                    <p className="text-[#8d3d32]">
                      Không thể tải danh sách thành viên.
                    </p>
                    <button
                      type="button"
                      className={compactSecondaryButtonClass}
                      onClick={() => linkCandidates.refetch()}
                    >
                      Thử lại
                    </button>
                  </div>
                ) : candidateGroups.length ? (
                  <div className="grid gap-7">
                    {candidateGroups.map((group) => (
                      <section key={group.tree.id}>
                        <div className="mb-3 flex items-center justify-between gap-3 border-b border-border-default pb-2">
                          <h2 className="m-0 font-display text-xl">
                            {group.tree.name}
                          </h2>
                          <span className="text-xs text-ink-subtle">
                            {group.persons.length} thành viên
                          </span>
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          {group.persons.map((candidate) => {
                            const selected = selectedCandidateIds.includes(
                              candidate.id,
                            );
                            return (
                              <article
                                key={`${group.tree.id}-${candidate.id}`}
                                className={`flex items-stretch overflow-hidden rounded-xl border transition-colors ${selected ? "border-accent bg-[#fff8e9]" : "border-border-default bg-white hover:bg-surface-hover"}`}
                              >
                                <label className="flex shrink-0 cursor-pointer items-center px-3 pl-4">
                                  <input
                                    type="checkbox"
                                    checked={selected}
                                    disabled={linkExistingPerson.isPending}
                                    onChange={() => {
                                      setSelectedCandidateIds((current) =>
                                        current.includes(candidate.id)
                                          ? current.filter(
                                              (id) => id !== candidate.id,
                                            )
                                          : [...current, candidate.id],
                                      );
                                      setCandidateSidebar({
                                        treeId: group.tree.id,
                                        personId: candidate.id,
                                      });
                                    }}
                                    className="size-4 accent-[#b87b24]"
                                    aria-label={`Chọn ${candidate.fullName}`}
                                  />
                                </label>
                                <button
                                  type="button"
                                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-3 text-left"
                                  onClick={() => {
                                    setSelectedCandidateIds((current) =>
                                      current.includes(candidate.id)
                                        ? current.filter(
                                            (id) => id !== candidate.id,
                                          )
                                        : [...current, candidate.id],
                                    );
                                    setCandidateSidebar({
                                      treeId: group.tree.id,
                                      personId: candidate.id,
                                    });
                                  }}
                                  disabled={linkExistingPerson.isPending}
                                >
                                  {candidate.avatarUrl ? (
                                    <img
                                      src={candidate.avatarUrl}
                                      alt=""
                                      className="size-12 shrink-0 rounded-full object-cover"
                                    />
                                  ) : (
                                    <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#dbe6e0] font-bold text-ink-soft">
                                      {candidate.fullName[0]}
                                    </span>
                                  )}
                                  <span className="min-w-0 flex-1">
                                    <strong className="block truncate text-sm text-ink">
                                      {candidate.fullName}
                                    </strong>
                                    <span className="mt-1 block text-xs text-ink-subtle">
                                      {selected
                                        ? "Đã chọn · Nhấn để bỏ chọn và xem thông tin"
                                        : "Nhấn để chọn và xem thông tin"}
                                    </span>
                                  </span>
                                </button>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <p className="py-10 text-center text-ink-subtle">
                    {candidateSearch.trim()
                      ? "Không tìm thấy thành viên phù hợp."
                      : "Không có thành viên nào từ gia phả khác để thêm."}
                  </p>
                )}
              </section>
              {candidateSidebar && (
                <PersonSidebar
                  treeId={candidateSidebar.treeId}
                  person={candidateDetail.data}
                  loading={candidateDetail.isLoading}
                  placement="fixed"
                  onClose={() => setCandidateSidebar(null)}
                  onSelectPerson={(nextPersonId) =>
                    setCandidateSidebar((current) =>
                      current
                        ? { ...current, personId: nextPersonId }
                        : current,
                    )
                  }
                />
              )}
            </div>
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,0.95fr)_minmax(0,1.65fr)]">
              <aside className="grid gap-5">
                <section
                  className={`${surfaceCardClass} flex flex-col items-center gap-4 p-6 text-center`}
                >
                  <div className="relative grid size-35 shrink-0 place-items-center overflow-hidden rounded-full bg-[#dbe6e0] font-display text-4xl font-bold text-ink-soft">
                    {pendingAvatar ? (
                      <img
                        src={pendingAvatar.previewUrl}
                        alt="Ảnh đại diện xem trước"
                        className="size-full object-cover"
                      />
                    ) : (
                      (String(form.fullName ?? "").trim()[0] ?? "?")
                    )}
                    <label className="absolute inset-x-0 bottom-0 flex cursor-pointer justify-center bg-black/55 py-2 text-white">
                      <Camera size={17} />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (!file) return;
                          if (pendingAvatar) {
                            URL.revokeObjectURL(pendingAvatar.previewUrl);
                            pendingImageUrls.current =
                              pendingImageUrls.current.filter(
                                (url) => url !== pendingAvatar.previewUrl,
                              );
                          }
                          const previewUrl = URL.createObjectURL(file);
                          pendingImageUrls.current.push(previewUrl);
                          setPendingAvatar({ file, previewUrl });
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  <div>
                    <p className="m-0 text-xs font-bold tracking-widest text-accent-deep">
                      HỒ SƠ THÀNH VIÊN MỚI
                    </p>
                    <h1 className="mt-1 mb-1 font-display text-2xl">
                      {String(form.fullName ?? "").trim() || "Chưa nhập họ tên"}
                    </h1>
                  </div>
                </section>
                <section className={`${surfaceCardClass} p-5`}>
                  <div className="mb-2">
                    <h2 className="m-0 font-display text-xl">Gia phả</h2>
                  </div>
                  <article className="py-3">
                    <Link
                      to={`/trees/${treeId}/tree`}
                      className="flex items-center justify-between gap-3 text-ink-soft no-underline transition-colors hover:text-accent-deep"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm leading-5 font-semibold">
                          {creationTree.data?.tree.name ??
                            (creationTree.isLoading
                              ? "Đang tải gia phả…"
                              : "Gia phả hiện tại")}
                        </span>
                        <span className="mt-0.5 block text-xs text-ink-subtle">
                          {creationTree.data
                            ? `${creationTree.data.tree.personCount} thành viên hiện tại`
                            : "Thành viên sẽ được thêm vào gia phả này"}
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0"
                      />
                    </Link>
                  </article>
                </section>
                <section className={`${surfaceCardClass} p-5`}>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="m-0 font-display text-xl">Thư viện ảnh</h2>
                    <label
                      className={`${compactPrimaryButtonClass} cursor-pointer`}
                    >
                      <Upload size={16} /> Thêm ảnh
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(event) => {
                          const selectedImages = Array.from(
                            event.target.files ?? [],
                          ).map((file) => {
                            const previewUrl = URL.createObjectURL(file);
                            pendingImageUrls.current.push(previewUrl);
                            return { file, previewUrl };
                          });
                          setPendingImages((current) => [
                            ...current,
                            ...selectedImages,
                          ]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  {pendingImages.length ? (
                    <div className="grid grid-cols-3 gap-3">
                      {pendingImages.map((image, index) => (
                        <figure
                          key={`${image.file.name}-${image.file.lastModified}-${index}`}
                          className="group relative m-0 aspect-square overflow-hidden rounded-xl bg-[#e7ede9]"
                        >
                          <img
                            src={image.previewUrl}
                            alt={image.file.name}
                            className="size-full object-cover"
                          />
                          <button
                            type="button"
                            aria-label={`Bỏ ảnh ${image.file.name}`}
                            onClick={() => {
                              URL.revokeObjectURL(image.previewUrl);
                              pendingImageUrls.current =
                                pendingImageUrls.current.filter(
                                  (url) => url !== image.previewUrl,
                                );
                              setPendingImages((current) =>
                                current.filter(
                                  (_, itemIndex) => itemIndex !== index,
                                ),
                              );
                            }}
                            className="absolute top-2 right-2 grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100"
                          >
                            <Trash2 size={15} />
                          </button>
                        </figure>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-ink-subtle">
                      Chưa có ảnh được chọn.
                    </p>
                  )}
                </section>
              </aside>
              <div className="grid gap-5">
                {creationTree.data && (
                  <RelationPicker
                    graph={creationTree.data}
                    value={relation}
                    onChange={setRelation}
                  />
                )}
                {sections.map((section) => (
                  <section
                    key={section.title}
                    className={`${surfaceCardClass} p-5`}
                  >
                    <h2 className="mt-0 mb-4 font-display text-xl">
                      {section.title}
                    </h2>
                    <div className="grid gap-4 md:grid-cols-2">
                      {section.fields.map((field) => (
                        <label
                          key={field.key}
                          className={`${formLabelClass} ${field.span ? "md:col-span-2" : ""}`}
                        >
                          {/* Ô nhập đứng trước trong DOM để bấm vào tên trường thì vào ô nhập, không bấm nhầm nút Ẩn/Hiện. */}
                          <FieldInput
                            field={field}
                            value={form[field.key]}
                            disabled={false}
                            onChange={(value) =>
                              setForm((current) => ({
                                ...current,
                                [field.key]: value,
                              }))
                            }
                          />
                          <FieldLabel
                            field={field}
                            hiddenFields={
                              form.hiddenFields as HideablePersonField[]
                            }
                            editing
                            onToggle={(key) => void toggleHidden(key)}
                          />
                        </label>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    );
  if (query.isLoading)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page text-ink-muted">
        Đang tải hồ sơ thành viên…
      </main>
    );
  if (!query.data)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page text-[#8d3d32]">
        Không tìm thấy thành viên hoặc bạn không có quyền xem.
      </main>
    );
  const person = query.data;
  const currentTree = person.visibleTrees.find((tree) => tree.id === treeId);
  const canEdit = person.canEditProfile;
  const hasActions =
    canEdit || person.canDelete || person.canAddRelatives;
  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <div className="mx-auto w-full">
        <PageBreadcrumbBar
          items={[
            {
              label: currentTree?.name ?? "Gia phả",
              to: `/trees/${treeId}/overview`,
            },
            { label: "Thành viên", to: `/trees/${treeId}/members` },
            { label: person.fullName },
          ]}
          headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-5 md:-mx-8"
        >
          {hasActions && (
            <div className="flex w-full flex-wrap items-center gap-2 min-[801px]:w-auto">
              {!editing && person.canAddRelatives && (
                <>
                  <Link
                    to={`/trees/${treeId}/persons/new?mode=new&relation=CHILD&anchor=${person.id}`}
                    className={compactSecondaryButtonClass}
                  >
                    <UserPlus size={16} /> Thêm con
                  </Link>
                  <Link
                    to={`/trees/${treeId}/persons/new?mode=new&relation=SPOUSE&anchor=${person.id}`}
                    className={compactSecondaryButtonClass}
                  >
                    <UserPlus size={16} /> Thêm {terms.spouseWord}
                  </Link>
                </>
              )}
              {!canEdit ? null : editing ? (
                <>
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    onClick={() => {
                      setForm(toForm(person));
                      setEditing(false);
                    }}
                  >
                    <X size={16} /> Hủy
                  </button>
                  <button
                    type="button"
                    className={compactPrimaryButtonClass}
                    disabled={save.isPending}
                    onClick={() => save.mutate()}
                  >
                    <Save size={16} />{" "}
                    {save.isPending ? "Đang lưu…" : "Lưu thay đổi"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  onClick={() => setEditing(true)}
                >
                  <Edit3 size={16} /> Chỉnh sửa
                </button>
              )}
              {person.canDelete && !editing && (
                <button
                  type="button"
                  className={compactDangerButtonClass}
                  disabled={deletion.deleting}
                  onClick={() =>
                    void deletion.request({
                      kind: "person",
                      id: person.id,
                      label: personLabel(person),
                    })
                  }
                >
                  <Trash2 size={16} />{" "}
                  {deletion.deleting ? "Đang xóa…" : "Xóa"}
                </button>
              )}
            </div>
          )}
        </PageBreadcrumbBar>
        <PageHeading title="Hồ sơ thành viên" className="mb-5" />
        {person.isMapped && !person.mappedToMe && (
          <p className="mt-0 mb-5 rounded-xl border border-border-default bg-[#f3f6f4] p-3 text-sm">
            Hồ sơ này đã liên kết với một tài khoản. Chỉ chính người đó sửa được
            thông tin và chọn trường nào hiển thị.
          </p>
        )}
        {person.mappedToMe && (
          <p className="mt-0 mb-5 rounded-xl border border-border-default bg-[#eef6f0] p-3 text-sm">
            Đây là hồ sơ của bạn. Bấm nút Ẩn/Hiện cạnh từng trường khi chỉnh sửa
            để chọn thông tin nào người khác thấy được. Trưởng họ cũng không
            thấy các trường bạn ẩn.
          </p>
        )}
        {editing && person.otherTreeCount > 0 && (
          <p className="mt-0 mb-5 rounded-xl border border-[#e7c98f] bg-[#fff8e9] p-3 text-sm text-[#7a571e]">
            Hồ sơ này cũng có trong {person.otherTreeCount} gia phả khác. Thay
            đổi ở đây sẽ cập nhật ở cả các gia phả đó.
          </p>
        )}
        {deletion.dialog}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,0.95fr)_minmax(0,1.65fr)]">
          <aside className="grid gap-5">
            <section
              className={`${surfaceCardClass} flex flex-col items-center gap-4 p-6 text-center`}
            >
              <div className="relative grid size-35 shrink-0 place-items-center overflow-hidden rounded-full bg-[#dbe6e0] font-display text-4xl font-bold text-ink-soft">
                {form.avatarUrl ? (
                  <img
                    src={String(form.avatarUrl)}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  person.fullName[0]
                )}
                {canEdit && (
                  <label className="absolute inset-x-0 bottom-0 flex cursor-pointer justify-center bg-black/55 py-2 text-white">
                    <Camera size={17} />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploading}
                      onChange={(event) =>
                        event.target.files?.[0] &&
                        upload(event.target.files[0], true)
                      }
                    />
                  </label>
                )}
              </div>
              <div>
                <h2 className="mt-1 mb-1 font-display text-2xl">
                  {person.fullName}
                </h2>
                <p className="m-0 text-sm text-ink-subtle">
                  Mã số trong gia phả: <strong>#{person.code}</strong>
                </p>
                {creationTree.data && (
                  <KinshipBadge
                    className="mt-3"
                    kinship={{
                      linked: myKinship.linked,
                      isMe: person.id === myKinship.meId,
                      call: myKinship.callOf(person.id),
                    }}
                  />
                )}
              </div>
            </section>
            <section className={`${surfaceCardClass} p-5`}>
              <div className="mb-2">
                <h2 className="m-0 font-display text-xl">Gia phả</h2>
              </div>
              {person.visibleTrees.length ? (
                <div className="divide-y divide-[#e2e8e4]">
                  {person.visibleTrees.map((tree) => {
                    const relatives = [...tree.relatives].sort(
                      (left, right) => {
                        const order = { PARENT: 0, SPOUSE: 1, CHILD: 2 };
                        return order[left.role] - order[right.role];
                      },
                    );
                    return (
                      <article key={tree.id} className="py-3">
                        <Link
                          to={`/trees/${tree.id}/tree?person=${person.id}`}
                          className="flex items-center justify-between gap-3 text-ink-soft no-underline transition-colors hover:text-accent-deep"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm leading-5 font-semibold">
                              {tree.name}
                            </span>
                            <span className="mt-0.5 block text-xs text-ink-subtle">
                              {tree.personCount} thành viên · {relatives.length}{" "}
                              người thân
                            </span>
                          </span>
                          <ChevronRight
                            aria-hidden="true"
                            className="size-4 shrink-0"
                          />
                        </Link>
                        {relatives.length ? (
                          <div className="mt-3 grid gap-1.5">
                            {relatives.map((relative) => (
                              <Link
                                key={`${relative.relationshipId}-${relative.role}`}
                                to={`/trees/${tree.id}/persons/${relative.person.id}`}
                                className="flex min-w-0 items-center gap-2 rounded-lg bg-[#f0f5f2] p-2 text-ink-strong no-underline transition-colors hover:bg-[#e3ece7]"
                              >
                                {relative.person.avatarUrl ? (
                                  <img
                                    src={relative.person.avatarUrl}
                                    alt=""
                                    className="size-8 shrink-0 rounded-full object-cover"
                                  />
                                ) : (
                                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#d8e5de] text-xs font-bold">
                                    {relative.person.fullName[0]}
                                  </span>
                                )}
                                <span className="min-w-0 flex-1">
                                  <strong className="block truncate text-xs">
                                    {relative.person.fullName}
                                  </strong>
                                  <small className="block truncate text-[0.68rem] text-ink-subtle">
                                    {relativeRoleLabel(terms, relative)}
                                  </small>
                                </span>
                                <ChevronRight
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0 text-[#82938b]"
                                />
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 mb-0 text-xs text-[#82938b]">
                            Chưa có quan hệ người thân trong gia phả này.
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="m-0 py-3 text-sm text-ink-subtle">
                  Chưa có gia phả nào được liên kết.
                </p>
              )}
            </section>
            <section className={`${surfaceCardClass} p-5`}>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="m-0 font-display text-xl">Thư viện ảnh</h2>
                </div>
                {canEdit && (
                  <label
                    className={`${compactPrimaryButtonClass} cursor-pointer`}
                  >
                    <Upload size={16} /> {uploading ? "Đang tải…" : "Thêm ảnh"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      disabled={uploading}
                      onChange={(event) =>
                        Array.from(event.target.files ?? []).forEach(
                          (file) => void upload(file, false),
                        )
                      }
                    />
                  </label>
                )}
              </div>
              <div className="grid grid-cols-3 gap-3">
                {person.images.map((image) => (
                  <figure
                    key={image.id}
                    className="group relative m-0 aspect-square overflow-hidden rounded-xl bg-[#e7ede9]"
                  >
                    <img
                      src={image.url}
                      alt={image.caption ?? "Ảnh thành viên"}
                      className="size-full object-cover"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        aria-label="Xóa ảnh"
                        onClick={async () => {
                          if (
                            await notice.confirm(
                              "Xóa ảnh",
                              "Ảnh sẽ bị xóa và không thể khôi phục.",
                            )
                          ) {
                            await deletePersonImage(treeId, personId, image.id);
                            await client.invalidateQueries({
                              queryKey: ["person", treeId, personId],
                            });
                          }
                        }}
                        className="absolute top-2 right-2 grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </figure>
                ))}
                {!person.images.length && (
                  <p className="col-span-full py-8 text-center text-ink-subtle">
                    Chưa có ảnh liên quan.
                  </p>
                )}
              </div>
            </section>
          </aside>
          <div className="grid gap-5">
            {sections.map((section) => (
              <section
                key={section.title}
                className={`${surfaceCardClass} p-5`}
              >
                <h2 className="mt-0 mb-4 font-display text-xl">
                  {section.title}
                </h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {section.fields.map((field) => (
                    <label
                      key={field.key}
                      className={`${formLabelClass} ${field.span ? "md:col-span-2" : ""}`}
                    >
                      <FieldInput
                        field={field}
                        value={form[field.key]}
                        disabled={!editing}
                        onChange={(value) =>
                          setForm((current) => ({
                            ...current,
                            [field.key]: value,
                          }))
                        }
                      />
                      <FieldLabel
                        field={field}
                        hiddenFields={
                          canEdit && Array.isArray(form.hiddenFields)
                            ? (form.hiddenFields as HideablePersonField[])
                            : null
                        }
                        editing={editing}
                        onToggle={(key) => void toggleHidden(key)}
                      />
                    </label>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

function FieldInput({
  field,
  value,
  disabled,
  onChange,
}: {
  field: Field;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const common = formInputClass;
  if (field.type === "textarea" || field.type === "json")
    return (
      <textarea
        rows={field.type === "json" ? 4 : 3}
        className={formTextareaClass}
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  if (field.type === "gender")
    return (
      <Select
        label={field.label}
        disabled={disabled}
        value={String(value ?? "UNKNOWN")}
        onChange={onChange}
        options={[
          { value: "MALE", label: "Nam", icon: Mars },
          { value: "FEMALE", label: "Nữ", icon: Venus },
          { value: "OTHER", label: "Khác", icon: CircleDot },
          { value: "UNKNOWN", label: "Chưa rõ", icon: CircleHelp },
        ]}
      />
    );
  if (field.type === "precision")
    return (
      <Select
        label={field.label}
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(next) => onChange(next || null)}
        options={[
          { value: "", label: "Chưa xác định", icon: CircleHelp },
          { value: "DAY", label: "Chính xác đến ngày", icon: CalendarDays },
          { value: "MONTH", label: "Chính xác đến tháng", icon: CalendarRange },
          { value: "YEAR", label: "Chính xác đến năm", icon: Calendar },
        ]}
      />
    );
  if (field.type === "boolean" || field.type === "leap")
    return (
      <Select
        label={field.label}
        disabled={disabled}
        value={String(Boolean(value))}
        onChange={(next) => onChange(next === "true")}
        options={
          field.type === "leap"
            ? [
                { value: "false", label: "Không" },
                { value: "true", label: "Có, tháng nhuận" },
              ]
            : [
                { value: "false", label: "Còn sống", icon: HeartPulse },
                { value: "true", label: "Đã mất", icon: Flower2 },
              ]
        }
      />
    );
  if (field.type === "number")
    return (
      <input
        type="number"
        inputMode="numeric"
        min={field.min}
        max={field.max}
        placeholder={field.hint}
        className={common}
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  return (
    <input
      type={
        field.type === "date"
          ? "date"
          : field.key === "email"
            ? "email"
            : "text"
      }
      className={common}
      disabled={disabled}
      value={String(value ?? "")}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/**
 * Gắn người mới vào cây ngay khi tạo. Người không phải trưởng họ bắt buộc chọn,
 * và chỉ chọn được người trong nhánh mình quản lý.
 */
function RelationPicker({
  graph,
  value,
  onChange,
}: {
  graph: FamilyTreeGraph;
  value: { kind: RelationKind; anchorPersonId: string; otherParentId: string };
  onChange: (value: {
    kind: RelationKind;
    anchorPersonId: string;
    otherParentId: string;
  }) => void;
}) {
  const terms = useKinshipTerms();
  const sets = permissionSets(graph.permissions);
  const isOwner = graph.permissions.isOwner;
  const allowed = value.kind === "PARENT" ? sets.parentEditable : sets.addRelative;
  const anchors = graph.nodes.filter((person) => allowed.has(person.id));
  const spouses = value.anchorPersonId
    ? graph.edges
        .filter(
          (edge) =>
            edge.type === "SPOUSE" &&
            [edge.fromPersonId, edge.toPersonId].includes(value.anchorPersonId),
        )
        .map((edge) =>
          edge.fromPersonId === value.anchorPersonId
            ? edge.toPersonId
            : edge.fromPersonId,
        )
        .map((id) => graph.nodes.find((person) => person.id === id))
        .filter((person) => person !== undefined)
    : [];
  return (
    <section className={`${surfaceCardClass} p-5`}>
      <h2 className="mt-0 mb-1 font-display text-xl">Vị trí trong cây</h2>
      <p className="mt-0 mb-4 text-sm text-ink-subtle">
        {isOwner
          ? "Gắn người mới với một người đã có. Để trống thì người mới là một nhánh riêng, chưa nối vào cây."
          : "Chọn người thân trong nhánh bạn quản lý. Người mới sẽ thuộc nhánh của bạn."}
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className={formLabelClass}>
          Quan hệ
          <Select<RelationKind>
            label="Quan hệ với người thân"
            value={value.kind}
            onChange={(kind) =>
              onChange({ kind, anchorPersonId: "", otherParentId: "" })
            }
            options={[
              {
                value: "CHILD",
                label: "Con của",
                icon: Baby,
                description: "Người mới là con của người thân",
              },
              {
                value: "SPOUSE",
                label: `${capitalize(terms.spouseWord)} của`,
                icon: Heart,
                description: `Người mới là ${terms.role("SPOUSE", "FEMALE")} hoặc ${terms.role("SPOUSE", "MALE")}`,
              },
              {
                value: "PARENT",
                label: `${capitalize(terms.parentWord)} của`,
                icon: UsersRound,
                description: `Người mới là ${terms.role("PARENT", "MALE")} hoặc ${terms.role("PARENT", "FEMALE")}`,
              },
            ]}
          />
        </div>
        <div className={formLabelClass}>
          Người thân {!isOwner && "*"}
          <PersonPicker
            label="Người thân"
            persons={anchors}
            value={value.anchorPersonId}
            onChange={(anchorPersonId) =>
              onChange({ ...value, anchorPersonId, otherParentId: "" })
            }
            allowClear
            placeholder={isOwner ? "Không gắn (nhánh riêng)" : "Chọn người thân"}
          />
        </div>
        {value.kind === "CHILD" && spouses.length > 0 && (
          <div className={`${formLabelClass} md:col-span-2`}>
            {capitalize(terms.parentWord)} còn lại
            <PersonPicker
              label={`${capitalize(terms.parentWord)} còn lại`}
              persons={spouses}
              value={value.otherParentId}
              onChange={(otherParentId) => onChange({ ...value, otherParentId })}
              allowClear
              placeholder="Không chọn"
            />
          </div>
        )}
      </div>
      {!isOwner && !anchors.length && (
        <p className="mt-3 mb-0 text-sm text-[#8d3d32]">
          Bạn chưa có nhánh nào để thêm người. Hãy nhờ trưởng họ cấp quyền.
        </p>
      )}
    </section>
  );
}
