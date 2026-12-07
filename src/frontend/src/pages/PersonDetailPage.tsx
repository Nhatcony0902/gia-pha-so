import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  PersonPrivacyField,
  PersonCreateInput,
} from "@family-tree/shared-types";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Edit3,
  Images,
  Link2,
  Network,
  Save,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
  Users,
  X,
} from "lucide-react";
import { CardHeader, cardHeadingClass } from "../features/overview/CardHeader";
import { PersonHistory } from "../features/history/PersonHistory";
import { Avatar } from "../components/ui/Avatar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { AskAiButton } from "../features/chatbot/AskAiButton";
import { BranchSummaryButton } from "../features/ai-assist/BranchSummaryButton";
import {
  getPersonDetail,
  getPersonLinkCandidates,
  linkPerson,
  updatePerson,
  uploadPersonImage,
} from "../features/family-tree/api";
import { draftCreatePerson, draftUpdatePerson } from "../features/drafts/api";
import { DraftChangeNote } from "../features/drafts/DraftBadge";
import { isDraftId } from "../features/drafts/marks";
import {
  EDIT_LOCK_MESSAGE,
  refreshDraft,
  useEditLock,
  usePersonDetail,
  useTreeGraph,
  viewHref,
} from "../features/drafts/view";
import { DraftMenu } from "../features/drafts/DraftBar";
import { KinshipBadge, PersonSidebar } from "../features/family-tree/PersonSidebar";
import { useDeletion } from "../features/family-tree/useDeletion";
import {
  initialRelation,
  RelationPicker,
  relationToRequest,
  withRelationDefaults,
  type RelationValue,
} from "../features/person-create/RelationPicker";
import {
  relativeRoleLabel,
  useKinshipTerms,
  useMyKinship,
} from "../features/kinship/useKinship";
import { personLabel } from "../lib/person-label";
import {
  emptyProfileForm as emptyForm,
  ProfileSections,
  togglePrivateField,
  toProfileForm as toForm,
  toProfilePayload as toPayload,
  type ProfileFormState,
} from "../features/person-profile/ProfileForm";
import {
  ProfileHeaderCard,
  profileColumnsClass,
} from "../features/person-profile/ProfileHeaderCard";
import {
  RuleWarningsDeclined,
  ruleErrorText,
  withRuleWarnings,
} from "../features/rules/rule-warnings";
import { ProfileAssets } from "../features/archive/ProfileAssets";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  surfaceCardClass,
} from "../lib/ui-classes";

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
  const query = usePersonDetail(treeId, personId, !isCreating);
  // Khi xem hồ sơ cũng cần cây để tính "bạn gọi người này là…". Theo chế độ xem (bản nháp:
  // người thân mới trong bản nháp cũng chọn được).
  const creationTree = useTreeGraph(treeId);
  const treeView = creationTree.view;
  // Đã có bản nháp mà đang xem Bản gốc: chỉ sửa tiếp ở Bản nháp (trừ hồ sơ của chính mình).
  const editLock = useEditLock(treeId);
  const requiresApproval = creationTree.data?.permissions.requiresApproval ?? true;
  const draftPerson = isDraftId(personId);
  const terms = useKinshipTerms();
  const myKinship = useMyKinship(creationTree.data);
  const treePersonIds = useMemo(
    () => new Set(creationTree.data?.nodes.map((node) => node.id) ?? []),
    [creationTree.data],
  );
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
  const [relation, setRelation] = useState<RelationValue>(() =>
    initialRelation(pageSearchParams),
  );
  // Mở trang với người thân có sẵn (từ nút "Thêm con/vợ chồng"): khi cây tải xong thì đặt người đó
  // làm bố/mẹ (theo giới tính) và điền số thứ tự mặc định.
  const relationReady = useRef(false);
  useEffect(() => {
    if (!creationTree.data || relationReady.current) return;
    relationReady.current = true;
    setRelation((current) => withRelationDefaults(creationTree.data!, current));
  }, [creationTree.data]);
  const deletion = useDeletion(treeId, () =>
    navigate(viewHref(`/trees/${treeId}/members`, { isDraft: true, changeSetId: null })),
  );
  // Thêm thành viên mới: giới tính chọn sẵn Nam.
  const [form, setForm] = useState<ProfileFormState>(() =>
    isCreating ? { ...emptyForm(), gender: "MALE" } : emptyForm(),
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
      if (editLock.locked && (isCreating || !query.data?.mappedToMe))
        throw new Error(EDIT_LOCK_MESSAGE);
      const payload = toPayload(form);
      if (isCreating) {
        const fullName = payload.fullName!;
        const gender = payload.gender!;
        if (!creationTree.data) throw new Error("Cây gia phả chưa tải xong, bạn thử lại nhé");
        const { relation: createRelation, error } = relationToRequest(
          creationTree.data,
          relation,
          form.gender,
        );
        if (error) throw new Error(error);
        const created = await withRuleWarnings(notice.confirm, (acceptWarnings) =>
          draftCreatePerson(treeId, {
            ...payload,
            acceptWarnings,
            fullName,
            gender,
            relation: createRelation,
          } satisfies PersonCreateInput),
        );
        return { kind: "draft" as const, createdId: created.createdId };
      }
      // Hồ sơ của chính mình: lưu thẳng vào trang cá nhân, không qua bản nháp hay duyệt.
      if (query.data?.mappedToMe) {
        await withRuleWarnings(notice.confirm, (acceptWarnings) =>
          updatePerson(treeId, personId, { ...payload, acceptWarnings }),
        );
        return { kind: "self" as const, createdId: null };
      }
      await withRuleWarnings(notice.confirm, (acceptWarnings) =>
        draftUpdatePerson(treeId, personId, { ...payload, acceptWarnings }),
      );
      return { kind: "draft" as const, createdId: null };
    },
    onSuccess: async (result) => {
      setEditing(false);
      if (result.kind === "self") {
        await Promise.all([
          client.invalidateQueries({ queryKey: ["person", treeId] }),
          client.invalidateQueries({ queryKey: ["trees"] }),
          client.invalidateQueries({ queryKey: ["tree-persons", treeId] }),
          client.invalidateQueries({ queryKey: ["tree-graph", treeId] }),
          refreshDraft(client, treeId),
        ]);
        notice.toast("Đã lưu hồ sơ của bạn", "success");
        return;
      }
      await refreshDraft(client, treeId);
      if (isCreating) {
        // Người mới mới ở bản nháp, chưa có hồ sơ thật để gắn ảnh: bỏ ảnh đã chọn và báo.
        const hadPhotos = Boolean(pendingAvatar) || pendingImages.length > 0;
        if (pendingAvatar) URL.revokeObjectURL(pendingAvatar.previewUrl);
        pendingImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
        pendingImageUrls.current = [];
        setPendingAvatar(null);
        setPendingImages([]);
        navigate(
          viewHref(`/trees/${treeId}/persons/${result.createdId}`, { isDraft: true, changeSetId: null }),
          { replace: true },
        );
        if (hadPhotos)
          notice.alert(
            "Ảnh chưa được tải lên",
            "Thành viên mới đang ở bản nháp nên chưa tải ảnh được. Hãy thêm ảnh sau khi thay đổi được ghi vào gia phả.",
          );
      } else treeView.setDraft(true);
      notice.toast(
        isCreating ? "Đã thêm thành viên vào bản nháp" : "Đã lưu thay đổi vào bản nháp",
        "success",
      );
    },
    onError: (error) => {
      if (error instanceof RuleWarningsDeclined) return;
      notice.alert("Không thể lưu", ruleErrorText(error));
    },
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
  /** Đổi Công khai/Riêng tư của một trường. */
  const togglePrivacy = (key: PersonPrivacyField) => togglePrivateField(key, setForm);
  /** Ảnh đại diện: tải lên rồi chờ bấm Lưu. Ảnh, tài liệu khác thêm ở mục tư liệu của hồ sơ. */
  const upload = async (file: File) => {
    setUploading(true);
    try {
      const image = await uploadPersonImage(treeId, personId, file);
      setForm((current) => ({
        ...current,
        avatarUrl: image.secure_url,
        avatarPublicId: image.public_id,
      }));
      setEditing(true);
      notice.toast("Ảnh đại diện đã sẵn sàng, hãy bấm Lưu", "success");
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
            headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8"
          >
            <DraftMenu treeId={treeId} requiresApproval={requiresApproval} />
          </PageBreadcrumbBar>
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
                    ? editLock.locked || save.isPending || !String(form.fullName ?? "").trim()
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
                  <Check size={16} />
                ) : (
                  <Link2 size={16} />
                )}
                {creationMode === "new"
                  ? save.isPending
                    ? "Đang lưu…"
                    : "Lưu"
                  : linkExistingPerson.isPending
                    ? "Đang thêm…"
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
                                  <Avatar
                                    name={candidate.fullName}
                                    src={candidate.avatarUrl}
                                    gender={candidate.gender}
                                    deceased={candidate.isDeceased}
                                    size="lg"
                                  />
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
            <div className="grid gap-5">
              <div className={profileColumnsClass}>
                <aside className="grid content-start gap-5">
                  <ProfileHeaderCard
                    name={String(form.fullName ?? "").trim() || "Chưa nhập họ tên"}
                    avatarUrl={pendingAvatar?.previewUrl ?? null}
                    gender={form.gender || undefined}
                    deceased={form.isDeceased}
                    subtitle="Hồ sơ thành viên mới"
                    onPickAvatar={(file) => {
                      if (pendingAvatar) {
                        URL.revokeObjectURL(pendingAvatar.previewUrl);
                        pendingImageUrls.current = pendingImageUrls.current.filter(
                          (url) => url !== pendingAvatar.previewUrl,
                        );
                      }
                      const previewUrl = URL.createObjectURL(file);
                      pendingImageUrls.current.push(previewUrl);
                      setPendingAvatar({ file, previewUrl });
                    }}
                  />
                  <section className={`${surfaceCardClass} p-5`}>
                    <CardHeader Icon={Network} title="Gia phả" className="mb-2" />
                    <Link
                      to={`/trees/${treeId}/tree`}
                      className="flex items-center justify-between gap-3 py-1 text-ink-soft no-underline transition-colors hover:text-accent-deep"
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
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
                    </Link>
                  </section>
                  <ProfileSections
                    form={form}
                    setForm={setForm}
                    editing
                    privateFields={form.privateFields}
                    onTogglePrivacy={(key) => void togglePrivacy(key)}
                    confirm={notice.confirm}
                    only={["contact"]}
                    narrow
                  />
                </aside>
                <div className="flex flex-col gap-5">
                  {creationTree.data && (
                    <RelationPicker
                      graph={creationTree.data}
                      value={relation}
                      onChange={setRelation}
                      newName={form.fullName}
                      newGender={form.gender}
                    />
                  )}
                  <ProfileSections
                    form={form}
                    setForm={setForm}
                    editing
                    privateFields={form.privateFields}
                    onTogglePrivacy={(key) => void togglePrivacy(key)}
                    confirm={notice.confirm}
                    only={["basic", "death", "story"]}
                    stretch
                  />
                </div>
              </div>
              <section className={`${surfaceCardClass} p-5`}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Images size={20} className="shrink-0 text-accent-deep" />
                    <div className="min-w-0">
                      <h2 className={cardHeadingClass}>Ảnh và tài liệu</h2>
                      <p className="m-0 mt-0.5 text-xs text-ink-subtle">
                        Ảnh chọn ở đây được tải lên khi tạo thành viên, mặc định Riêng tư. Tài
                        liệu, liên kết thêm trong trang hồ sơ sau khi tạo.
                      </p>
                    </div>
                  </div>
                  <label className={`${compactPrimaryButtonClass} cursor-pointer`}>
                    <Upload size={16} /> Thêm ảnh
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(event) => {
                        const selectedImages = Array.from(event.target.files ?? []).map((file) => {
                          const previewUrl = URL.createObjectURL(file);
                          pendingImageUrls.current.push(previewUrl);
                          return { file, previewUrl };
                        });
                        setPendingImages((current) => [...current, ...selectedImages]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                </div>
                {pendingImages.length ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
                    {pendingImages.map((image, index) => (
                      <figure
                        key={`${image.file.name}-${image.file.lastModified}-${index}`}
                        className="group relative m-0 aspect-square overflow-hidden rounded-lg bg-neutral-250"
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
                            pendingImageUrls.current = pendingImageUrls.current.filter(
                              (url) => url !== image.previewUrl,
                            );
                            setPendingImages((current) =>
                              current.filter((_, itemIndex) => itemIndex !== index),
                            );
                          }}
                          className="absolute top-1.5 right-1.5 grid size-7 cursor-pointer place-items-center rounded-full border-0 bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <Trash2 size={14} />
                        </button>
                      </figure>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 py-6 text-center text-sm text-ink-subtle">
                    Chưa có ảnh được chọn.
                  </p>
                )}
              </section>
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
  // Hồ sơ của chính mình lưu thẳng (không qua bản nháp) nên không bị khóa.
  const canEdit = person.canEditProfile && (!editLock.locked || person.mappedToMe);
  const canDelete = person.canDelete && !editLock.locked;
  // Bị khóa vì đang xem Bản gốc: vẫn hiện nút nhưng không bấm được.
  const editLockedHere = person.canEditProfile && !canEdit;
  const hasActions = person.canEditProfile || person.canDelete;
  const relatives = [...(currentTree?.relatives ?? [])].sort((left, right) => {
    const order = { PARENT: 0, SPOUSE: 1, CHILD: 2 };
    return order[left.role] - order[right.role];
  });
  const sectionProps = {
    form,
    setForm,
    editing,
    privateFields: canEdit && person.privateFields ? form.privateFields : null,
    onTogglePrivacy: (key: PersonPrivacyField) => void togglePrivacy(key),
    confirm: notice.confirm,
    lockedEmail: person.mappedToMe,
    assistPerson: { treeId, personId: person.id },
  };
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
          headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8"
        >
          {(hasActions || !editing) && (
            <div className="flex w-full flex-wrap items-center gap-2 min-[801px]:w-auto">
              {/* Người tạo trong bản nháp không có ở bản gốc nên không cho chuyển chế độ xem ở đây. */}
              {!editing && !draftPerson && <DraftMenu treeId={treeId} requiresApproval={requiresApproval} />}
              {!editing && (
                <AskAiButton
                  treeId={treeId}
                  about={{ kind: "person", id: person.id }}
                  subject={person.fullName}
                />
              )}
              {!editing && relatives.some((relative) => relative.role === "CHILD") && (
                <BranchSummaryButton
                  treeId={treeId}
                  personId={person.id}
                  personName={person.fullName}
                />
              )}
              {editLockedHere ? (
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled
                  title={EDIT_LOCK_MESSAGE}
                >
                  <Edit3 size={16} /> Chỉnh sửa
                </button>
              ) : !canEdit ? null : editing ? (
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
                  disabled={!canDelete || deletion.deleting}
                  title={canDelete ? undefined : EDIT_LOCK_MESSAGE}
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
        {(treeView.isDraft || draftPerson) && (
          <div className="mb-5 empty:hidden">
            <DraftChangeNote person={person} />
          </div>
        )}
        {person.isMapped && !person.mappedToMe && (
          <p className="mt-0 mb-5 flex items-center gap-2 rounded-xl border border-[#e7c98f] bg-[#fff8e9] px-3 py-2.5 text-sm text-[#7a571e]">
            <TriangleAlert size={16} className="shrink-0 text-[#c28b32]" />
            Bạn không có quyền sửa hồ sơ đã liên kết với tài khoản khác.
          </p>
        )}
        {person.mappedToMe && (
          <p className="mt-0 mb-5 rounded-xl border border-border-default bg-brand-50 p-3 text-sm">
            Đây là hồ sơ của bạn. Bấm nút Công khai/Riêng tư cạnh từng trường khi chỉnh sửa
            để chọn thông tin nào người khác thấy được. Trưởng họ cũng không
            thấy các trường Riêng tư của bạn.
          </p>
        )}
        {editing && person.otherTreeCount > 0 && (
          <p className="mt-0 mb-5 rounded-xl border border-[#e7c98f] bg-[#fff8e9] p-3 text-sm text-[#7a571e]">
            Hồ sơ này cũng có trong {person.otherTreeCount} gia phả khác. Thay
            đổi ở đây sẽ cập nhật ở cả các gia phả đó.
          </p>
        )}
        {deletion.dialog}
        <div className="grid gap-5">
          <div className={profileColumnsClass}>
            <aside className="grid content-start gap-5">
              <ProfileHeaderCard
                name={String(form.fullName || person.fullName)}
                avatarUrl={form.avatarUrl ? String(form.avatarUrl) : null}
                gender={form.gender || person.gender}
                deceased={form.isDeceased}
                subtitle={
                  draftPerson ? (
                    "Thành viên mới trong bản nháp, có mã số khi được ghi vào gia phả"
                  ) : (
                    <>
                      Mã số trong gia phả: <strong>#{person.code}</strong>
                    </>
                  )
                }
                // Người mới trong bản nháp chưa có hồ sơ thật để tải ảnh lên.
                onPickAvatar={canEdit && !draftPerson ? (file) => void upload(file) : undefined}
                uploading={uploading}
                email={String(form.email ?? "").trim() || null}
                accountLinked={person.isMapped}
              >
                {creationTree.data && (
                  <KinshipBadge
                    className="mt-2"
                    kinship={{
                      linked: myKinship.linked,
                      isMe: person.id === myKinship.meId,
                      call: myKinship.callOf(person.id),
                    }}
                  />
                )}
              </ProfileHeaderCard>
              <section className={`${surfaceCardClass} p-5`}>
                <CardHeader
                  Icon={Users}
                  title="Người thân"
                  to={viewHref(`/trees/${treeId}/tree?person=${person.id}`, treeView)}
                  linkLabel="Xem trên cây"
                />
                {relatives.length ? (
                  <div className="grid gap-1.5">
                    {relatives.map((relative) => (
                      <Link
                        key={`${relative.relationshipId}-${relative.role}`}
                        to={viewHref(`/trees/${treeId}/persons/${relative.person.id}`, treeView)}
                        className="flex min-w-0 items-center gap-2 rounded-lg bg-neutral-100 p-2 text-ink-strong no-underline transition-colors hover:bg-neutral-250"
                      >
                        <Avatar
                          name={relative.person.fullName}
                          src={relative.person.avatarUrl}
                          gender={relative.person.gender}
                          deceased={relative.person.isDeceased}
                          size="sm"
                        />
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
                          className="size-3.5 shrink-0 text-neutral-700"
                        />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-sm text-ink-subtle">
                    Chưa có người thân trong gia phả này.
                  </p>
                )}
              </section>
              <ProfileSections {...sectionProps} only={["contact"]} narrow />
            </aside>
            <div className="flex flex-col gap-5">
              <ProfileSections {...sectionProps} only={["basic", "death", "story"]} stretch />
            </div>
          </div>
          {!draftPerson && (
            <ProfileAssets
              target={{ type: "person", treeId, personId }}
              assets={person.assets}
              canUpload={canEdit}
              treeId={treeId}
              archivePersonId={person.id}
              onChanged={() =>
                void Promise.all([
                  client.invalidateQueries({ queryKey: ["person", treeId, personId] }),
                  client.invalidateQueries({ queryKey: ["archive", treeId] }),
                  client.invalidateQueries({ queryKey: ["archive-summary", treeId] }),
                ])
              }
            />
          )}
          {!draftPerson && (
            <PersonHistory treeId={treeId} personId={person.id} personIds={treePersonIds} />
          )}
        </div>
      </div>
    </main>
  );
}
