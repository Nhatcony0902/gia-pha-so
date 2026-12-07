import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MarriageStatus,
  PrimitiveRelationship,
  RelationshipInput,
} from "@family-tree/shared-types";
import { FileSpreadsheet, ImageDown, LoaderCircle, Plus, ScanText } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar } from "../components/PageHeader";
import { draftCreateRelationship, draftUpdateRelationship } from "../features/drafts/api";
import { DraftMenu } from "../features/drafts/DraftBar";
import { draftChangesOf } from "../features/drafts/marks";
import {
  EDIT_LOCK_MESSAGE,
  refreshDraft,
  useEditLock,
  usePersonDetail,
  useTreeGraph,
  viewHref,
} from "../features/drafts/view";
import { useDeletion } from "../features/family-tree/useDeletion";
import {
  canEditRelationship,
  permissionSets,
} from "../features/family-tree/permissions";
import { FamilyDiagram } from "../features/family-tree/FamilyDiagram";
import {
  EmptySidebar,
  PersonSidebar,
  RelationshipSidebar,
} from "../features/family-tree/PersonSidebar";
import { getTreePersons } from "../features/family-tree/api";
import { downloadWorkbook, type SheetData } from "../features/family-tree/excel-export";
import { MemberList, memberSheet } from "../features/family-tree/MemberList";
import {
  PersonAddChoiceDialog,
  RelationshipFormDialog,
} from "../features/family-tree/ManagementDialogs";
import { RelationshipList, relationshipSheet } from "../features/family-tree/RelationshipList";
import { ImportFromDocumentDialog } from "../features/import/ImportFromDocumentDialog";
import {
  RuleWarningsDeclined,
  ruleErrorText,
  withRuleWarnings,
} from "../features/rules/rule-warnings";
import { useKinshipTerms, useMyKinship } from "../features/kinship/useKinship";
import { capitalize } from "@family-tree/shared-types/kinship";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../lib/ui-classes";

const routeStateClass =
  "grid min-h-[calc(100vh-var(--app-header-h))] place-content-center justify-items-center gap-[0.8rem] bg-surface-page p-4 text-center text-ink-muted [&>h1]:m-0 [&>h1]:font-display [&>h1]:text-xl [&>h1]:text-ink [&>p]:m-0 [&>a]:font-bold [&>a]:text-accent-deep";

export function FamilyTreePage({
  view,
}: {
  view: "tree" | "members" | "relationships";
}) {
  const { treeId = "" } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const notice = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("person");
  const relationshipKey = searchParams.get("relationship");
  const activeTab = view;
  const [personChoiceOpen, setPersonChoiceOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  /** Sơ đồ gắn hàm mở hộp xuất ảnh vào đây; nút Xuất ảnh ở thanh trên gọi nó. */
  const exportRef = useRef<(() => void) | null>(null);
  /** Bảng Thành viên hoặc Quan hệ đang mở gắn hàm tạo sheet Excel (chỉ các cột đang bật) vào đây. */
  const sheetRef = useRef<(() => SheetData) | null>(null);
  const [excelBusy, setExcelBusy] = useState(false);
  /** Bảng thông tin bên phải của sơ đồ: mỗi lần vào trang đều ẩn, bấm nút ở thanh công cụ để mở. */
  const [panelOpen, setPanelOpen] = useState(false);
  const [relationshipEditor, setRelationshipEditor] = useState<
    PrimitiveRelationship | "new" | null
  >(null);
  const graph = useTreeGraph(treeId);
  const treeView = graph.view;
  const detail = usePersonDetail(treeId, selectedId);
  const draftChanges = draftChangesOf(graph.data);
  // Đã có bản nháp mà đang xem Bản gốc: khóa mọi thao tác sửa, chỉ sửa tiếp ở Bản nháp.
  const editLock = useEditLock(treeId);
  const readOnly =
    editLock.locked || Boolean(graph.data && "readOnly" in graph.data && graph.data.readOnly);
  const terms = useKinshipTerms();
  const myKinship = useMyKinship(graph.data);
  const saveRelationship = useMutation({
    mutationFn: async (input: RelationshipInput) => {
      if (editLock.locked) throw new Error(EDIT_LOCK_MESSAGE);
      return withRuleWarnings(notice.confirm, (acceptWarnings) =>
        relationshipEditor === "new" || !relationshipEditor
          ? draftCreateRelationship(treeId, { ...input, acceptWarnings })
          : draftUpdateRelationship(treeId, relationshipEditor.id, { ...input, acceptWarnings }),
      );
    },
    onSuccess: () => {
      void refreshDraft(client, treeId);
      setRelationshipEditor(null);
      treeView.setDraft(true);
      notice.toast("Đã thêm vào bản nháp", "success");
    },
    onError: (error) => {
      if (error instanceof RuleWarningsDeclined) return;
      notice.alert("Không thể lưu quan hệ", ruleErrorText(error));
    },
  });
  const deletion = useDeletion(treeId, () => closeSidebar());
  const deletingRelationshipId =
    deletion.deleting && deletion.deletingTarget?.kind === "relationship"
      ? deletion.deletingTarget.id
      : undefined;

  const { callOf, meId } = myKinship;
  const memberKinshipOf = useMemo(
    () =>
      myKinship.linked
        ? (personId: string) => {
            if (personId === meId) return "Bạn";
            const call = callOf(personId);
            return call ? capitalize(call) : null;
          }
        : undefined,
    [callOf, meId, myKinship.linked],
  );
  /** Đổi người/quan hệ đang chọn, giữ chế độ xem (bản nháp) trên URL. */
  const selectParams = (next: Record<string, string>) =>
    setSearchParams(
      {
        ...(treeView.isDraft ? { view: "draft" } : {}),
        ...(treeView.changeSetId ? { changeSet: treeView.changeSetId } : {}),
        ...next,
      },
      { replace: true },
    );
  const closeSidebar = () => selectParams({});
  const selectPerson = (personId: string) => selectParams({ person: personId });
  const selectedRelationship = useMemo(() => {
    if (!graph.data || !relationshipKey) return null;
    if (relationshipKey.startsWith("parent:")) {
      const relationshipId = relationshipKey.slice("parent:".length);
      const relationship = graph.data.edges.find(
        (edge) => edge.id === relationshipId && edge.type === "PARENT_CHILD",
      );
      const parent = graph.data.nodes.find(
        (person) => person.id === relationship?.fromPersonId,
      );
      const child = graph.data.nodes.find(
        (person) => person.id === relationship?.toPersonId,
      );
      if (!relationship || !parent || !child) return null;
      return {
        type: "PARENT_CHILD" as const,
        parents: [{ person: parent, relationship }],
        child,
        birthOrder: relationship.birthOrder,
      };
    }
    if (relationshipKey.startsWith("family:")) {
      const [firstId, secondId, childId] = relationshipKey
        .slice("family:".length)
        .split("::");
      if (!firstId || !secondId || !childId) return null;
      const child = graph.data.nodes.find((person) => person.id === childId);
      if (!child) return null;
      const parents = graph.data.edges
        .filter(
          (edge) =>
            edge.type === "PARENT_CHILD" &&
            edge.toPersonId === childId &&
            [firstId, secondId].includes(edge.fromPersonId),
        )
        .flatMap((relationship) => {
          const person = graph.data!.nodes.find(
            (node) => node.id === relationship.fromPersonId,
          );
          return person ? [{ person, relationship }] : [];
        });
      if (!parents.length) return null;
      const birthOrder = graph.data.edges.find(
        (edge) =>
          edge.type === "PARENT_CHILD" &&
          edge.toPersonId === childId &&
          [firstId, secondId].includes(edge.fromPersonId),
      )?.birthOrder;
      return {
        type: "PARENT_CHILD" as const,
        parents,
        child,
        birthOrder: birthOrder ?? null,
      };
    }
    const [firstId, secondId] = relationshipKey.split("::");
    const first = graph.data.nodes.find((person) => person.id === firstId);
    const second = graph.data.nodes.find((person) => person.id === secondId);
    if (!first || !second) return null;
    const spouse = graph.data.edges.find(
      (edge) =>
        edge.type === "SPOUSE" &&
        [edge.fromPersonId, edge.toPersonId].includes(firstId!) &&
        [edge.fromPersonId, edge.toPersonId].includes(secondId!),
    );
    const parentsByChild = new Map<string, Set<string>>();
    for (const edge of graph.data.edges) {
      if (
        edge.type !== "PARENT_CHILD" ||
        (edge.fromPersonId !== firstId && edge.fromPersonId !== secondId)
      )
        continue;
      const parents = parentsByChild.get(edge.toPersonId) ?? new Set<string>();
      parents.add(edge.fromPersonId);
      parentsByChild.set(edge.toPersonId, parents);
    }
    const children = [...parentsByChild]
      .filter(([, parents]) => parents.has(firstId!) && parents.has(secondId!))
      .map(([childId]) =>
        graph.data!.nodes.find((person) => person.id === childId),
      )
      .filter((person) => person !== undefined);
    return {
      type: "SPOUSE" as const,
      first,
      second,
      children,
      relationship: spouse,
      status: (spouse?.marriageStatus ?? "CO_PARENT") as
        MarriageStatus | "CO_PARENT",
    };
  }, [graph.data, relationshipKey]);
  const confirmDeleteRelationship = (relationship: PrimitiveRelationship) =>
    deletion.request({
      kind: "relationship",
      id: relationship.id,
      label: "quan hệ này",
    });
  const confirmDeletePerson = (personId: string) =>
    deletion.request({
      kind: "person",
      id: personId,
      label:
        graph.data?.nodes.find((node) => node.id === personId)?.fullName ??
        "thành viên này",
    });
  // Trên sơ đồ, bảng thông tin ẩn/hiện như menu: đang ẩn thì bấm vào người chỉ chọn, không mở bảng.
  // Danh sách thành viên/quan hệ: bấm một dòng là mở bảng như trước.
  const panelToggleable = activeTab === "tree";
  const hasSelection = Boolean(selectedId || selectedRelationship);
  const selectedOpen = panelToggleable ? panelOpen : hasSelection;
  const hidePanel = panelToggleable ? () => setPanelOpen(false) : closeSidebar;

  if (graph.isLoading)
    return (
      <main className={routeStateClass}>
        <LoaderCircle size={36} className="animate-spin text-focus" aria-hidden="true" />
        <p>Đang dựng sơ đồ gia phả…</p>
      </main>
    );
  if (graph.isError || !graph.data)
    return (
      <main className={routeStateClass}>
        <h1>Không thể mở gia phả</h1>
        <p>Gia phả không tồn tại hoặc bạn không có quyền xem.</p>
        <button
          type="button"
          className={compactSecondaryButtonClass}
          onClick={() => graph.refetch()}
        >
          Thử lại
        </button>
        <Link to="/">Về danh sách</Link>
      </main>
    );

  const permissions = graph.data.permissions;
  const canExport = permissions.canExport;
  /** File có hai sheet: bảng đang mở theo cột đang bật, bảng còn lại theo cột mặc định. */
  const exportExcel = async () => {
    const current = sheetRef.current?.();
    if (!current || !graph.data) return;
    setExcelBusy(true);
    try {
      const sheets =
        activeTab === "members"
          ? [current, relationshipSheet(graph.data.nodes, graph.data.edges, terms)]
          : [
              memberSheet(
                (
                  await client.fetchQuery({
                    queryKey: ["tree-persons", treeId],
                    queryFn: () => getTreePersons(treeId),
                  })
                ).persons,
              ),
              current,
            ];
      const name = graph.data.tree.name.replace(/[\\/:*?"<>|]/g, " ").trim() || "Gia phả";
      await downloadWorkbook(`${name} - thành viên và quan hệ.xlsx`, sheets);
    } catch (error) {
      notice.alert(
        "Không xuất được file Excel",
        error instanceof Error ? error.message : "Vui lòng thử lại.",
      );
    } finally {
      setExcelBusy(false);
    }
  };
  const sets = permissionSets(permissions);
  const isOwner = permissions.isOwner;
  const canAddPerson = !readOnly && (isOwner || sets.addRelative.size > 0);
  const canAddRelationship = !readOnly && (isOwner || sets.structure.size > 0);
  // Nút ở đầu trang vẫn hiện (bị khóa, có giải thích) khi chỉ vì đang xem Bản gốc mà có bản nháp.
  const graphReadOnly = Boolean("readOnly" in graph.data && graph.data.readOnly);
  const showAddPerson = !graphReadOnly && (isOwner || sets.addRelative.size > 0);
  const showAddRelationship = !graphReadOnly && (isOwner || sets.structure.size > 0);
  const lockTitle = (title: string) => (editLock.locked ? EDIT_LOCK_MESSAGE : title);
  const relationshipEditable = (relationship: PrimitiveRelationship) =>
    !readOnly &&
    draftChanges?.relationships[relationship.id]?.mark !== "REMOVED" &&
    canEditRelationship(sets, relationship);
  const selectedRelationshipEditable = selectedRelationship && !readOnly
    ? selectedRelationship.type === "PARENT_CHILD"
      ? sets.parentEditable.has(selectedRelationship.child.id)
      : sets.structure.has(selectedRelationship.first.id) ||
        sets.structure.has(selectedRelationship.second.id)
    : false;
  return (
    <main className="relative grid h-[calc(100vh-var(--app-header-h))] grid-rows-[auto_minmax(0,1fr)] bg-surface-page text-ink">
      <PageBreadcrumbBar
        headerClassName="@container z-3 border-b border-border-default bg-surface-soft px-5"
        contentClassName="w-full min-w-0 justify-between gap-4"
        items={[
          { label: graph.data.tree.name, to: `/trees/${treeId}/overview` },
          {
            label:
              activeTab === "tree"
                ? "Cây gia phả"
                : activeTab === "members"
                  ? "Thành viên"
                  : "Quan hệ",
          },
        ]}
      >
        {/*
          Header luôn một hàng: hẹp thì ẩn số liệu, hẹp nữa thì nút chỉ còn biểu tượng
          (đo theo bề ngang header, không theo màn hình, vì còn sidebar trái).
        */}
        <div className="flex shrink-0 items-center gap-4 text-[0.84rem] text-neutral-800">
          <div className="flex items-center gap-x-4 whitespace-nowrap @max-[60rem]:hidden">
            {activeTab !== "relationships" && (
              <span>{graph.data.tree.personCount} thành viên</span>
            )}
            {activeTab !== "members" && (
              <span>{graph.data.edges.length} quan hệ</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <DraftMenu
              treeId={treeId}
              requiresApproval={permissions.requiresApproval}
              onSelect={(id) => selectPerson(id)}
            />
            {canExport && activeTab !== "tree" && !treeView.isDraft && (
              <button
                type="button"
                className={compactSecondaryButtonClass}
                disabled={excelBusy || !graph.data.nodes.length}
                title="Tải file Excel gồm hai sheet: Thành viên và Quan hệ"
                onClick={() => void exportExcel()}
              >
                {excelBusy ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <FileSpreadsheet size={16} />
                )}
                <span className="whitespace-nowrap @max-[44rem]:sr-only">Xuất Excel</span>
              </button>
            )}
            {canExport && activeTab === "tree" && (
              <button
                type="button"
                className={compactSecondaryButtonClass}
                disabled={!graph.data.nodes.length}
                title={
                  graph.data.nodes.length
                    ? "Xuất sơ đồ đang xem thành ảnh PNG, JPG hoặc SVG"
                    : "Gia phả chưa có ai để xuất ảnh"
                }
                onClick={() => exportRef.current?.()}
              >
                <ImageDown size={16} />
                <span className="whitespace-nowrap @max-[44rem]:sr-only">Xuất ảnh</span>
              </button>
            )}
            {showAddPerson && activeTab !== "relationships" && (
              <button
                type="button"
                className={compactSecondaryButtonClass}
                disabled={!canAddPerson}
                onClick={() => canAddPerson && setImportOpen(true)}
                title={lockTitle("AI đọc ảnh hoặc PDF gia phả để liệt kê người và quan hệ")}
              >
                <ScanText size={16} />
                <span className="whitespace-nowrap @max-[44rem]:sr-only">Nhập từ ảnh, PDF</span>
              </button>
            )}
            {showAddPerson && activeTab !== "relationships" && (
              <button
                type="button"
                title={lockTitle("Thêm thành viên")}
                className={compactPrimaryButtonClass}
                disabled={!canAddPerson}
                onClick={() =>
                  !canAddPerson
                    ? undefined
                    : isOwner
                    ? setPersonChoiceOpen(true)
                    : navigate(viewHref(`/trees/${treeId}/persons/new?mode=new`, treeView))
                }
              >
                <Plus size={16} />
                <span className="whitespace-nowrap @max-[44rem]:sr-only">Thêm thành viên</span>
              </button>
            )}
            {showAddRelationship && activeTab !== "members" && (
              <button
                type="button"
                className={compactPrimaryButtonClass}
                onClick={() => canAddRelationship && setRelationshipEditor("new")}
                disabled={!canAddRelationship || graph.data.nodes.length < 2}
                title={lockTitle(
                  graph.data.nodes.length < 2
                    ? "Cần ít nhất hai thành viên để tạo quan hệ"
                    : "Thêm quan hệ",
                )}
              >
                <Plus size={16} />
                <span className="whitespace-nowrap @max-[44rem]:sr-only">Thêm quan hệ</span>
              </button>
            )}
          </div>
        </div>
      </PageBreadcrumbBar>
      <div className="relative row-start-2 grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden">
        {activeTab === "tree" ? (
          <section
            className={`relative min-h-0 min-w-0 transition-[margin-right] duration-250 ${selectedOpen ? "min-[801px]:mr-92" : ""}`}
            aria-label="Sơ đồ gia phả tương tác"
          >
            <FamilyDiagram
              key={treeId}
              treeId={treeId}
              graph={graph.data}
              selectedId={selectedId}
              relationshipKey={relationshipKey}
              onSelectPerson={selectPerson}
              onSelectRelationship={(key) => selectParams({ relationship: key })}
              draftChanges={draftChanges}
              kinship={myKinship}
              terms={terms}
              panelOpen={panelOpen}
              onPanelToggle={() => setPanelOpen((open) => !open)}
              exportRef={exportRef}
            />
          </section>
        ) : activeTab === "members" ? (
          <MemberList
            treeId={treeId}
            onSelectPerson={selectPerson}
            sidebarOpen={selectedOpen}
            kinshipOf={memberKinshipOf}
            exportRef={sheetRef}
          />
        ) : (
          <RelationshipList
            persons={graph.data.nodes}
            relationships={graph.data.edges}
            sidebarOpen={selectedOpen}
            onSelectPerson={selectPerson}
            deletingId={deletingRelationshipId}
            onEdit={setRelationshipEditor}
            onDelete={async (relationship) => {
              await confirmDeleteRelationship(relationship);
            }}
            readOnly={!canAddRelationship}
            canEdit={relationshipEditable}
            draftChanges={draftChanges}
            exportRef={sheetRef}
          />
        )}
        {selectedOpen && !hasSelection && <EmptySidebar />}
        {selectedOpen && selectedId && (
          <PersonSidebar
            treeId={treeId}
            person={detail.data}
            loading={detail.isLoading}
            onClose={hidePanel}
            // Trên sơ đồ đã có nút ẩn/hiện bảng ở thanh công cụ nên không cần nút đóng.
            closable={!panelToggleable}
            onSelectPerson={selectPerson}
            kinship={{
              linked: myKinship.linked,
              isMe: selectedId === meId,
              call: callOf(selectedId),
            }}
            {...(!readOnly && sets.deletable.has(selectedId)
              ? {
                  onDelete: () => void confirmDeletePerson(selectedId),
                  deleting: deletion.deleting,
                }
              : {})}
          />
        )}
        {selectedOpen && selectedRelationship && (
          <RelationshipSidebar
            {...selectedRelationship}
            readOnly={!selectedRelationshipEditable}
            onClose={hidePanel}
            closable={!panelToggleable}
            onSelectPerson={selectPerson}
            onEdit={setRelationshipEditor}
            onDelete={(relationship) =>
              void confirmDeleteRelationship(relationship)
            }
            deletingId={deletingRelationshipId}
          />
        )}
        {deletion.dialog}
      </div>
      {personChoiceOpen && (
        <PersonAddChoiceDialog
          onClose={() => setPersonChoiceOpen(false)}
          onSelect={(mode) => {
            setPersonChoiceOpen(false);
            // Giữ chế độ xem: đang ở Bản nháp thì trang thêm người cũng ở Bản nháp.
            navigate(viewHref(`/trees/${treeId}/persons/new?mode=${mode}`, treeView));
          }}
        />
      )}
      {importOpen && (
        <ImportFromDocumentDialog treeId={treeId} onClose={() => setImportOpen(false)} />
      )}
      {relationshipEditor && (
        <RelationshipFormDialog
          key={relationshipEditor === "new" ? "new" : relationshipEditor.id}
          persons={graph.data.nodes}
          edges={graph.data.edges}
          relationship={
            relationshipEditor === "new" ? undefined : relationshipEditor
          }
          pending={saveRelationship.isPending}
          onClose={() => {
            if (saveRelationship.isPending) return;
            setRelationshipEditor(null);
          }}
          onSubmit={(value) => saveRelationship.mutate(value)}
        />
      )}
    </main>
  );
}
