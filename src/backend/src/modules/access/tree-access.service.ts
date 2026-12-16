import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma, TreeRole } from "@prisma/client";
import type { TreePermissions } from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import {
  coverage,
  TreeGraph,
  validGrantIds,
  type Coverage,
} from "./tree-graph.js";
import { publicPerson, redactPerson } from "./person-privacy.js";

type Db = PrismaService | Prisma.TransactionClient;

const treeNotFound = () =>
  new NotFoundException({
    code: "TREE_NOT_FOUND",
    message: "Không tìm thấy gia phả",
  });

export type TreeMembership = {
  treeId: string;
  userId: string;
  role: TreeRole;
  personId: string | null;
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  canExport: boolean;
  requiresApproval?: boolean;
};

const membershipSelect = {
  treeId: true,
  userId: true,
  role: true,
  personId: true,
  canCreateEvent: true,
  canContributeArchive: true,
  canExport: true,
  requiresApproval: true,
} as const;

const publicMembership = (treeId: string): TreeMembership => ({
  treeId,
  userId: "",
  role: "GUEST",
  personId: null,
  canCreateEvent: false,
  canContributeArchive: false,
  canExport: false,
  requiresApproval: false,
});

export const forbidden = (code: string, message: string) =>
  new ForbiddenException({ code, message });

export const OWNER_ONLY = "Chỉ trưởng họ (chủ gia phả) làm được việc này";

export class TreeAccess {
  private coverageCache: Coverage | null = null;

  constructor(
    readonly membership: TreeMembership,
    readonly graph: TreeGraph,
    readonly grants: Array<{ personId: string }>,
    readonly mapped: Map<string, string>,
    readonly mappedHere: Set<string>,
    readonly publicView = false,
  ) {}

  viewPerson<
    T extends {
      id: string;
      privateFields?: readonly string[] | null;
      isDeceased: boolean;
      birthMonth?: number | null;
      birthDay?: number | null;
    },
  >(person: T): T {
    return this.publicView
      ? publicPerson(person, this.isMapped(person.id))
      : redactPerson(person, this.canEditProfile(person.id));
  }

  get treeId() {
    return this.membership.treeId;
  }
  get userId() {
    return this.membership.userId;
  }
  get isOwner() {
    return this.membership.role === "OWNER";
  }
  get canCreateEvent() {
    return this.isOwner || this.membership.canCreateEvent;
  }
  get canContributeArchive() {
    return this.isOwner || this.membership.canContributeArchive;
  }
  get canExport() {
    return this.isOwner || this.membership.canExport;
  }
  get requiresApproval() {
    return !this.isOwner && Boolean(this.membership.requiresApproval);
  }

  get coverage() {
    this.coverageCache ??= coverage(this.graph, this.grants);
    return this.coverageCache;
  }

  inTree(personId: string) {
    return this.graph.personIds.has(personId);
  }
  isMapped(personId: string) {
    return this.mapped.has(personId);
  }
  isMappedHere(personId: string) {
    return this.mappedHere.has(personId);
  }

  canEditAround(personId: string) {
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.covered.has(personId);
  }

  canAddRelativesTo(personId: string) {
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.blood.has(personId);
  }

  canEditParentsOf(childId: string) {
    if (!this.inTree(childId)) return false;
    return this.isOwner || this.coverage.bloodNonRoot.has(childId);
  }

  canDeletePerson(personId: string) {
    if (!this.inTree(personId) || this.isMappedHere(personId)) return false;
    return this.isOwner || this.coverage.coveredNonRoot.has(personId);
  }

  canEditProfile(personId: string) {
    const mappedUser = this.mapped.get(personId);
    if (mappedUser) return mappedUser === this.userId;
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.covered.has(personId);
  }

  canMap(personId: string) {
    if (!this.inTree(personId) || this.isMapped(personId)) return false;
    return this.isOwner || this.coverage.covered.has(personId);
  }

  canDelegate(personId: string) {
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.blood.has(personId);
  }

  get managesAnyBranch() {
    return this.isOwner || this.coverage.blood.size > 0;
  }

  assertOwner() {
    if (!this.isOwner) throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);
  }

  permissions(): TreePermissions {
    const ids = [...this.graph.personIds];
    return {
      isOwner: this.isOwner,
      canCreateEvent: this.canCreateEvent,
      canContributeArchive: this.canContributeArchive,
      canExport: this.canExport,
      requiresApproval: this.requiresApproval,
      canManageTree: this.isOwner,
      structurePersonIds: ids.filter((id) => this.canEditAround(id)),
      addRelativePersonIds: ids.filter((id) => this.canAddRelativesTo(id)),
      parentEditablePersonIds: ids.filter((id) => this.canEditParentsOf(id)),
      deletablePersonIds: ids.filter((id) => this.canDeletePerson(id)),
      profileEditablePersonIds: ids.filter((id) => this.canEditProfile(id)),
      mappablePersonIds: ids.filter((id) => this.canMap(id)),
      mappedPersonIds: ids.filter((id) => this.isMapped(id)),
      mappedHerePersonIds: ids.filter((id) => this.isMappedHere(id)),
      delegablePersonIds: ids.filter((id) => this.canDelegate(id)),
      branchRootIds: [...new Set(this.grants.map((grant) => grant.personId))].filter((id) =>
        this.inTree(id),
      ),
    };
  }
}

@Injectable()
export class TreeAccessService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async membership(treeId: string, userId: string, db: Db = this.prisma) {
    const membership = await db.membership.findUnique({
      where: { treeId_userId: { treeId, userId } },
      select: membershipSelect,
    });
    if (!membership) throw treeNotFound();
    return membership;
  }

  async owner(treeId: string, userId: string, db: Db = this.prisma) {
    const membership = await this.membership(treeId, userId, db);
    if (membership.role !== "OWNER")
      throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);
    return membership;
  }

  async graph(treeId: string, db: Db = this.prisma) {
    const [persons, relationships] = await Promise.all([
      db.familyTreePerson.findMany({
        where: { treeId },
        select: { personId: true },
      }),
      db.relationship.findMany({
        where: { treeId },
        select: { typeCode: true, fromPersonId: true, toPersonId: true },
      }),
    ]);
    return new TreeGraph(
      persons.map((person) => person.personId),
      relationships,
    );
  }

  async load(treeId: string, userId: string, db: Db = this.prisma) {
    return this.loadFor(await this.membership(treeId, userId, db), db);
  }

  async viewer(treeId: string, userId: string | null, db: Db = this.prisma) {
    if (userId) {
      const membership = await db.membership.findUnique({
        where: { treeId_userId: { treeId, userId } },
        select: membershipSelect,
      });
      if (membership) return this.loadFor(membership, db);
    }
    const tree = await db.familyTree.findFirst({
      where: { id: treeId, visibility: "PUBLIC" },
      select: { id: true },
    });
    if (!tree) throw treeNotFound();
    return this.loadFor(publicMembership(treeId), db, true);
  }

  private async loadFor(membership: TreeMembership, db: Db, publicView = false) {
    const { treeId, userId } = membership;
    const [graph, grants, mapped] = await Promise.all([
      this.graph(treeId, db),
      membership.role === "OWNER" || publicView
        ? Promise.resolve([])
        : db.treeGrant.findMany({
            where: { treeId, userId },
            select: { personId: true },
          }),
      this.mappedUsers(treeId, db),
    ]);
    return new TreeAccess(membership, graph, grants, mapped.byPerson, mapped.here, publicView);
  }

  async pruneGrants(treeId: string, db: Db = this.prisma) {
    const [graph, grants, owner] = await Promise.all([
      this.graph(treeId, db),
      db.treeGrant.findMany({
        where: { treeId },
        select: {
          id: true,
          userId: true,
          personId: true,
          grantedById: true,
        },
      }),
      db.membership.findFirst({
        where: { treeId, role: "OWNER" },
        select: { userId: true },
      }),
    ]);
    const valid = validGrantIds(graph, grants, owner?.userId ?? "");
    const invalid = grants.filter((grant) => !valid.has(grant.id));
    if (!invalid.length) return [];
    await db.treeGrant.deleteMany({
      where: { id: { in: invalid.map((grant) => grant.id) } },
    });
    await db.auditLog.createMany({
      data: invalid.map((grant) => ({
        treeId,
        actorId: null,
        targetUserId: grant.userId,
        action: "GRANT_REMOVED",
        entityType: "GRANT",
        entityId: grant.id,
        details: { personId: grant.personId, reason: "GRANTOR_LOST_SCOPE" },
      })),
    });
    return invalid;
  }

  async handOverGrants(treeId: string, leavingUserId: string, db: Db = this.prisma) {
    const [given, own] = await Promise.all([
      db.treeGrant.findMany({
        where: { treeId, grantedById: leavingUserId, userId: { not: leavingUserId } },
        select: { id: true, personId: true },
      }),
      db.treeGrant.findMany({
        where: { treeId, userId: leavingUserId },
        select: { personId: true, grantedById: true },
      }),
    ]);
    if (!given.length) return 0;
    const graph = await this.graph(treeId, db);
    let count = 0;
    for (const grant of given) {
      const parent = own.find(
        (branch) => branch.grantedById && coverage(graph, [branch]).blood.has(grant.personId),
      );
      if (!parent) continue;
      await db.treeGrant.update({
        where: { id: grant.id },
        data: { grantedById: parent.grantedById },
      });
      count++;
    }
    return count;
  }

  async mappedUsers(treeId: string, db: Db = this.prisma) {
    const rows = await db.membership.findMany({
      where: {
        personId: { not: null },
        person: { familyTrees: { some: { treeId } } },
      },
      select: { personId: true, userId: true, treeId: true },
    });
    return {
      byPerson: new Map(rows.map((row) => [row.personId!, row.userId])),
      here: new Set(
        rows.filter((row) => row.treeId === treeId).map((row) => row.personId!),
      ),
    };
  }
}
