import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MarriageStatus,
  PrimitiveRelationship,
  RelationshipInput,
} from "@family-tree/shared-types";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar } from "../components/PageHeader";
import {
  createRelationship,
  getPersonDetail,
  getTreeGraph,
  updateRelationship,
} from "../features/family-tree/api";
import { useDeletion } from "../features/family-tree/useDeletion";
import {
  canEditRelationship,
  permissionSets,
} from "../features/family-tree/permissions";
import { FamilyDiagram } from "../features/family-tree/FamilyDiagram";
import {
  PersonSidebar,
  RelationshipSidebar,
} from "../features/family-tree/PersonSidebar";
import { MemberList } from "../features/family-tree/MemberList";
import {
  PersonAddChoiceDialog,
  RelationshipFormDialog,
} from "../features/family-tree/ManagementDialogs";
import { RelationshipList } from "../features/family-tree/RelationshipList";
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
  const [relationshipEditor, setRelationshipEditor] = useState<
    PrimitiveRelationship | "new" | null
  >(null);
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    enabled: Boolean(treeId),
  });
  const detail = useQuery({
    queryKey: ["person", treeId, selectedId],
    queryFn: () => getPersonDetail(treeId, selectedId!),
    enabled: Boolean(treeId && selectedId),
  });
  const terms = useKinshipTerms();
  const myKinship = useMyKinship(graph.data);
  const saveRelationship = useMutation({
    mutationFn: (input: RelationshipInput) =>
      relationshipEditor === "new" || !relationshipEditor
        ? createRelationship(treeId, input)
        : updateRelationship(treeId, relationshipEditor.id, input),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["tree-graph", treeId] });
      client.invalidateQueries({ queryKey: ["person", treeId] });
      setRelationshipEditor(null);
      notice.toast("Đã lưu quan hệ", "success");
    },
    onError: (error) =>
      notice.alert(
        "Không thể lưu quan hệ",
        error instanceof Error ? error.message : "Vui lòng thử lại",
      ),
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
  const closeSidebar = () => setSearchParams({}, { replace: true });
  const selectPerson = (personId: string) =>
    setSearchParams({ person: personId }, { replace: true });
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
  const selectedOpen = Boolean(selectedId || selectedRelationship);

  if (graph.isLoading)
    return (
      <main className={routeStateClass}>
        <div className="size-10 animate-[spin_0.8s_linear_infinite] rounded-full border-[3px] border-focus border-t-accent" />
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
  const sets = permissionSets(permissions);
  const isOwner = permissions.isOwner;
  const canAddPerson = isOwner || sets.addRelative.size > 0;
  const canAddRelationship = isOwner || sets.structure.size > 0;
  const relationshipEditable = (relationship: PrimitiveRelationship) =>
    canEditRelationship(sets, relationship);
  const selectedRelationshipEditable = selectedRelationship
    ? selectedRelationship.type === "PARENT_CHILD"
      ? sets.parentEditable.has(selectedRelationship.child.id)
      : sets.structure.has(selectedRelationship.first.id) ||
        sets.structure.has(selectedRelationship.second.id)
    : false;
  return (
    <main className="relative grid h-[calc(100vh-var(--app-header-h))] grid-rows-[auto_minmax(0,1fr)] bg-surface-page text-ink">
      <PageBreadcrumbBar
        headerClassName="z-3 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-5"
        contentClassName="w-full justify-between gap-4"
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
        <div className="flex w-full flex-wrap items-center justify-between gap-[1.2rem] text-[0.84rem] text-[#5d7167] min-[801px]:w-auto">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {activeTab !== "relationships" && (
              <span>{graph.data.tree.personCount} thành viên</span>
            )}
            {activeTab !== "members" && (
              <span>{graph.data.edges.length} quan hệ</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canAddPerson && activeTab !== "relationships" && (
              <button
                type="button"
                className={compactPrimaryButtonClass}
                onClick={() =>
                  isOwner
                    ? setPersonChoiceOpen(true)
                    : navigate(`/trees/${treeId}/persons/new?mode=new`)
                }
              >
                <Plus size={16} /> Thêm thành viên
              </button>
            )}
            {canAddRelationship && activeTab !== "members" && (
              <button
                type="button"
                className={compactPrimaryButtonClass}
                onClick={() => setRelationshipEditor("new")}
                disabled={graph.data.nodes.length < 2}
                title={
                  graph.data.nodes.length < 2
                    ? "Cần ít nhất hai thành viên để tạo quan hệ"
                    : undefined
                }
              >
                <Plus size={16} /> Thêm quan hệ
              </button>
            )}
          </div>
        </div>
      </PageBreadcrumbBar>
      <div className="relative grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden">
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
              onSelectRelationship={(key) =>
                setSearchParams({ relationship: key }, { replace: true })
              }
              kinship={myKinship}
              terms={terms}
            />
          </section>
        ) : activeTab === "members" ? (
          <MemberList
            treeId={treeId}
            onSelectPerson={selectPerson}
            sidebarOpen={selectedOpen}
            kinshipOf={memberKinshipOf}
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
          />
        )}
        {selectedId && (
          <PersonSidebar
            treeId={treeId}
            person={detail.data}
            loading={detail.isLoading}
            onClose={closeSidebar}
            onSelectPerson={selectPerson}
            kinship={{
              linked: myKinship.linked,
              isMe: selectedId === meId,
              call: callOf(selectedId),
            }}
            {...(sets.deletable.has(selectedId)
              ? {
                  onDelete: () => void confirmDeletePerson(selectedId),
                  deleting: deletion.deleting,
                }
              : {})}
          />
        )}
        {selectedRelationship && (
          <RelationshipSidebar
            {...selectedRelationship}
            readOnly={!selectedRelationshipEditable}
            onClose={closeSidebar}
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
            navigate(`/trees/${treeId}/persons/new?mode=${mode}`);
          }}
        />
      )}
      {relationshipEditor && (
        <RelationshipFormDialog
          key={relationshipEditor === "new" ? "new" : relationshipEditor.id}
          persons={graph.data.nodes}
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
