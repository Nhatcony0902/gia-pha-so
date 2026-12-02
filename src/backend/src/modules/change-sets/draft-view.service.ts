import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type {
  DeletionImpact,
  DraftGraphResponse,
  DraftPersonDetail,
  DraftPersonListResponse,
  LinkedPerson,
  PersonSidebarDetail,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { forbidden, TreeAccessService } from "../access/tree-access.service.js";
import { coverage, type Removal } from "../access/tree-graph.js";
import { normalizePrivateFields } from "../access/person-privacy.js";
import { summaryInclude, treeSummary } from "../access/tree-summary.js";
import { TreesService } from "../trees/trees.service.js";
import { loadBaseTree } from "./base-tree.js";
import { ChangeSetsService, type DryRun } from "./change-sets.service.js";
import {
  familiesOf,
  overlayAccess,
  toEdge,
  toListItem,
  toNode,
  toRelated,
  visibleProfile,
} from "./draft-view.js";
import { isDraftId, opFromStored } from "./ops.js";
import { applyOps, type OverlayPerson } from "./overlay.js";

const notFound = () =>
  new NotFoundException({ code: "DRAFT_NOT_FOUND", message: "Không tìm thấy bản nháp" });
const notInDraft = () =>
  new NotFoundException({ code: "PERSON_NOT_FOUND", message: "Không tìm thấy thành viên trong bản nháp" });
const structureForbidden = () =>
  forbidden("TREE_STRUCTURE_FORBIDDEN", "Bạn không có quyền thay đổi phần này của cây gia phả");

const emptyDry: DryRun = { stale: new Map(), errors: new Map(), violations: [] };

/**
 * Xem gia phả ở chế độ bản nháp: cây, danh sách, hồ sơ và ảnh hưởng khi xóa, tính trên cây hiện
 * tại đã chồng bản nháp. Mặc định là bản nháp của chính người xem; trưởng họ xem được bản nháp
 * người khác đã gửi duyệt (`changeSetId`).
 */
@Injectable()
export class DraftViewService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(TreesService) private readonly trees: TreesService,
    @Inject(ChangeSetsService) private readonly drafts: ChangeSetsService,
  ) {}

  private async context(treeId: string, userId: string, changeSetId?: string) {
    const access = await this.access.load(treeId, userId);
    const changeSet = changeSetId
      ? await this.prisma.changeSet.findFirst({
          where: { id: changeSetId, treeId, status: { in: ["DRAFT", "PENDING"] } },
          include: { ops: { orderBy: { seq: "asc" } } },
        })
      : await this.drafts.openDraft(treeId, userId);
    if (
      changeSetId &&
      (!changeSet ||
        (changeSet.authorId !== userId && !(access.isOwner && changeSet.status === "PENDING")))
    )
      throw notFound();
    const ops = changeSet?.ops.map(opFromStored) ?? [];
    const base = await loadBaseTree(this.prisma, treeId);
    const dry = changeSet ? await this.drafts.dryRun(treeId, changeSet.authorId, ops, base) : emptyDry;
    const overlay = applyOps(base, ops, { stale: dry.stale });
    const summary = changeSet ? await this.drafts.summary(changeSet, ops, base, dry) : null;
    const readOnly = Boolean(changeSet && (changeSet.authorId !== userId || changeSet.status === "PENDING"));
    const viewAccess = overlayAccess(access, overlay);
    /** Người mới trong bản nháp: người xem (tác giả hoặc trưởng họ) luôn thấy đủ. */
    const canSee = (id: string) => isDraftId(id) || access.canEditProfile(id);
    const visible = (person: OverlayPerson) => visibleProfile(person, canSee(person.id));
    return { access, viewAccess, overlay, base, summary, readOnly, canSee, visible };
  }

  private async treeOf(treeId: string, userId: string) {
    const tree = await this.prisma.familyTree.findUniqueOrThrow({
      where: { id: treeId },
      include: summaryInclude(userId),
    });
    return treeSummary(tree);
  }

  async graph(treeId: string, userId: string, changeSetId?: string): Promise<DraftGraphResponse> {
    const view = await this.context(treeId, userId, changeSetId);
    const persons = [...view.overlay.persons.values(), ...view.overlay.removedPersons.values()];
    return {
      tree: await this.treeOf(treeId, userId),
      nodes: persons
        .map((person) => toNode(view.visible(person)))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi")),
      edges: [...view.overlay.edges.values(), ...view.overlay.removedEdges.values()].map(toEdge),
      permissions: view.viewAccess.permissions(),
      draft: view.summary,
      changes: view.overlay.changes,
      readOnly: view.readOnly,
    };
  }

  async persons(treeId: string, userId: string, changeSetId?: string): Promise<DraftPersonListResponse> {
    const view = await this.context(treeId, userId, changeSetId);
    const persons = [...view.overlay.persons.values(), ...view.overlay.removedPersons.values()];
    return {
      tree: await this.treeOf(treeId, userId),
      persons: persons
        .map((person) => toListItem(view.visible(person)))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, "vi")),
      draft: view.summary,
      changes: view.overlay.changes,
      readOnly: view.readOnly,
    };
  }

  async person(
    treeId: string,
    personId: string,
    userId: string,
    changeSetId?: string,
  ): Promise<DraftPersonDetail> {
    const view = await this.context(treeId, userId, changeSetId);
    const { overlay, base } = view;
    const removed = overlay.removedPersons.has(personId);
    const raw = overlay.persons.get(personId) ?? overlay.removedPersons.get(personId);
    if (!raw) throw notInDraft();
    const draft = isDraftId(personId);
    const real: PersonSidebarDetail | null = draft
      ? null
      : await this.trees.person(treeId, personId, userId);
    const canSee = view.canSee(personId);
    const profile = view.visible(raw);
    // Người sẽ xóa: vẫn hiện các quan hệ sẽ mất cùng họ.
    const persons = removed ? new Map([...overlay.persons, ...overlay.removedPersons]) : overlay.persons;
    const edges = removed ? [...overlay.edges.values(), ...overlay.removedEdges.values()] : overlay.edges.values();
    const { parents, partnerFamilies } = familiesOf(personId, persons, edges, (person) =>
      toRelated(view.visible(person)),
    );
    const change = overlay.changes.persons[personId] ?? null;
    const original = base.persons.get(personId);
    const editable = !view.readOnly && !removed;
    const value = (field: keyof OverlayPerson) => (profile[field] as string | null | undefined) ?? null;
    return {
      ...(real ?? {
        assets: [],
        visibleTrees: [],
        isMapped: false,
        mappedToMe: false,
        canInvite: false,
        otherTreeCount: 0,
      }),
      ...toNode(profile),
      birthPlace: value("birthPlace"),
      deathPlace: value("deathPlace"),
      hometown: value("hometown"),
      occupation: value("occupation"),
      title: value("title"),
      phone: value("phone"),
      email: value("email"),
      address: value("address"),
      addressLocation: (profile.addressLocation as PersonSidebarDetail["addressLocation"]) ?? null,
      biography: value("biography"),
      biographyAiGenerated: Boolean(value("biography")) && Boolean(profile.biographyAiGenerated),
      notes: value("notes"),
      burialPlace: value("burialPlace"),
      parents,
      partnerFamilies,
      canEditProfile: editable && canSee && view.viewAccess.canEditProfile(personId),
      canDelete: editable && view.viewAccess.canDeletePerson(personId),
      canAddRelatives: editable && view.viewAccess.canAddRelativesTo(personId),
      canInvite: editable && !draft && Boolean(real?.canInvite),
      privateFields: canSee ? normalizePrivateFields(raw.privateFields as string[]) : null,
      draftChange: change
        ? {
            ...change,
            original:
              original && change.mark === "MODIFIED"
                ? Object.fromEntries(
                    change.fields.map((field) => [
                      field,
                      visibleProfile(original, canSee)[field as keyof OverlayPerson] ?? null,
                    ]),
                  )
                : {},
          }
        : null,
    };
  }

  /** Ảnh hưởng khi xóa một người, tính trên cây đã chồng bản nháp. */
  async personDeletionImpact(treeId: string, personId: string, userId: string): Promise<DeletionImpact> {
    const view = await this.context(treeId, userId);
    const access = view.viewAccess;
    if (!access.inTree(personId)) throw notInDraft();
    if (access.isMappedHere(personId))
      throw new ConflictException({
        code: "PERSON_MAPPED",
        message: "Người này đã liên kết với một tài khoản. Hãy gỡ liên kết trước khi xóa",
      });
    if (!access.canDeletePerson(personId)) throw structureForbidden();
    return this.impact(view, access.graph.disconnectedAfterPersonRemoval(personId), {
      removedPersonId: personId,
    });
  }

  /** Ảnh hưởng khi xóa một quan hệ, tính trên cây đã chồng bản nháp. */
  async relationshipDeletionImpact(
    treeId: string,
    relationshipId: string,
    userId: string,
  ): Promise<DeletionImpact> {
    const view = await this.context(treeId, userId);
    const edge = view.overlay.edges.get(relationshipId);
    if (!edge)
      throw new NotFoundException({
        code: "RELATIONSHIP_NOT_FOUND",
        message: "Không tìm thấy quan hệ trong bản nháp",
      });
    const access = view.viewAccess;
    const allowed =
      access.isOwner ||
      (edge.type === "PARENT_CHILD"
        ? access.canEditParentsOf(edge.toPersonId)
        : access.canEditAround(edge.fromPersonId) || access.canEditAround(edge.toPersonId));
    if (!allowed) throw structureForbidden();
    const graphEdge = { typeCode: edge.type, fromPersonId: edge.fromPersonId, toPersonId: edge.toPersonId };
    return this.impact(view, access.graph.disconnectedAfterEdgeRemoval(graphEdge), {
      removedEdge: graphEdge,
    });
  }

  private impact(
    view: Awaited<ReturnType<DraftViewService["context"]>>,
    pieces: Set<string>[],
    removal: Removal,
  ): DeletionImpact {
    const access = view.viewAccess;
    const persons: LinkedPerson[] = pieces
      .flatMap((piece) => [...piece])
      .map((id) => view.overlay.persons.get(id)!)
      .map((person) => ({ id: person.id, fullName: String(person.fullName), code: person.code }))
      .sort((a, b) => (a.code ?? 0) - (b.code ?? 0));
    const after = access.isOwner ? null : coverage(access.graph.without(removal), access.grants).covered;
    return {
      disconnected: persons,
      mappedDisconnected: persons.filter((person) => access.isMappedHere(person.id)),
      lostAccess: after ? persons.filter((person) => !after.has(person.id)) : [],
    };
  }
}
