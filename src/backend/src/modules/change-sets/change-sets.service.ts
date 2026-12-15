import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type ChangeSet } from "@prisma/client";
import type {
  DeletionMode,
  DraftMutationResponse,
  DraftResponse,
  DraftSummary,
  RuleViolationView,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { forbidden, TreeAccess, TreeAccessService } from "../access/tree-access.service.js";
import { recordTreeChanges } from "../history/record.js";
import { TreeGraph } from "../access/tree-graph.js";
import { TreesService, newWriteEffect, type WriteEffect } from "../trees/trees.service.js";
import { collectRuleViolations, assertRuleViolations, treesOfPersons } from "../trees/rule-guard.js";
import { planImport } from "../trees/import-plan.js";
import type {
  CreatePersonDto,
  CreateRelationshipDto,
  TreeImportDto,
  UpdatePersonDto,
  UpdateRelationshipDto,
} from "../trees/trees.dto.js";
import { loadBaseTree } from "./base-tree.js";
import {
  draftId,
  isDraftId,
  opFromStored,
  sameValue,
  storedOp,
  withoutOps,
  type DraftOp,
  type DraftOpBody,
  type DraftPersonInput,
  type DraftRelationshipInput,
} from "./ops.js";
import {
  applyOps,
  composeOp,
  type BaseTree,
  type DraftIntent,
  type ExternalStale,
} from "./overlay.js";

/** Số thao tác tối đa trong một bản nháp. */
export const DRAFT_MAX_OPS = 300;
const TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 } as const;

/** Kết quả chạy thử bản nháp trên cây hiện tại (đã rollback). */
export type DryRun = {
  /** Thao tác không ghi được: lỗi phát hiện từ dữ liệu cây hoặc khi ghi thử. */
  stale: ExternalStale;
  /** Lỗi gốc khi ghi thử, để báo đúng lỗi cho người vừa thêm thao tác. */
  errors: Map<string, HttpException>;
  violations: RuleViolationView[];
};

class Rollback extends Error {
  constructor(readonly value: unknown) {
    super("rollback");
  }
}

const withoutWarnings = <T extends object>(body: T) => {
  const { acceptWarnings: _accepted, ...rest } = body as T & { acceptWarnings?: unknown };
  return rest;
};

const draftLocked = () =>
  new ConflictException({
    code: "DRAFT_LOCKED",
    message: "Bản nháp đang chờ trưởng họ duyệt. Hãy rút lại để sửa tiếp",
  });

const violationKey = (violation: RuleViolationView) => `${violation.rule}|${violation.message}`;

const draftStale = () =>
  new ConflictException({
    code: "DRAFT_STALE",
    message:
      "Một số thay đổi trong bản nháp không còn ghi được vì gia phả đã thay đổi. Hãy xem lại các thay đổi bị đánh dấu",
  });

export const changeRequestUrl = (treeId: string, changeSetId: string) =>
  `/trees/${treeId}/history?view=requests&changeSet=${changeSetId}`;

/**
 * Bản nháp chỉnh sửa gia phả: soạn (gộp thao tác, kiểm tra bằng cách ghi thử rồi rollback),
 * bỏ thao tác, hủy bản nháp. Ghi thật (xuất bản, duyệt) dùng cùng `replay`.
 */
@Injectable()
export class ChangeSetsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(TreesService) private readonly trees: TreesService,
  ) {}

  // ── Đọc ─────────────────────────────────────────────────────────────

  /** Bản nháp đang mở của tài khoản trên gia phả này. */
  openDraft(treeId: string, userId: string, db: Prisma.TransactionClient | PrismaService = this.prisma) {
    return db.changeSet.findFirst({
      where: { treeId, authorId: userId, status: { in: ["DRAFT", "PENDING"] } },
      include: { ops: { orderBy: { seq: "asc" } } },
    });
  }

  async getDraft(treeId: string, userId: string): Promise<DraftResponse> {
    await this.access.membership(treeId, userId);
    const draft = await this.openDraft(treeId, userId);
    if (!draft) return { draft: null };
    const ops = draft.ops.map(opFromStored);
    const base = await loadBaseTree(this.prisma, treeId);
    return { draft: await this.summary(draft, ops, base, await this.dryRun(treeId, userId, ops, base)) };
  }

  /** Tóm tắt bản nháp kèm trạng thái từng thao tác so với cây hiện tại. */
  async summary(
    changeSet: ChangeSet,
    ops: DraftOp[],
    base: BaseTree,
    dry: DryRun,
  ): Promise<DraftSummary> {
    const users = new Map(
      (
        await this.prisma.user.findMany({
          where: {
            id: { in: [changeSet.authorId, changeSet.decidedById].filter((id): id is string => Boolean(id)) },
          },
          select: { id: true, name: true },
        })
      ).map((user) => [user.id, user]),
    );
    const overlay = applyOps(base, ops, { stale: dry.stale });
    const rejected = changeSet.status !== "APPLIED" && changeSet.decidedAt;
    return {
      id: changeSet.id,
      treeId: changeSet.treeId,
      status: changeSet.status,
      author: users.get(changeSet.authorId) ?? { id: changeSet.authorId, name: "Tài khoản đã xóa" },
      note: changeSet.note,
      submittedAt: changeSet.submittedAt?.toISOString() ?? null,
      rejection: rejected
        ? {
            by: changeSet.decidedById ? (users.get(changeSet.decidedById) ?? null) : null,
            at: changeSet.decidedAt!.toISOString(),
            reason: changeSet.decisionNote,
          }
        : null,
      createdAt: changeSet.createdAt.toISOString(),
      updatedAt: changeSet.updatedAt.toISOString(),
      ops: overlay.changes.ops,
      ruleViolations: dry.violations,
      canSubmit:
        ops.length > 0 &&
        overlay.changes.ops.every((status) => status.state !== "STALE") &&
        !dry.violations.some((violation) => violation.level === "ENFORCE"),
    };
  }

  // ── Ghi thử và ghi thật ───────────────────────────────────────────────

  /**
   * Ghi lần lượt các thao tác trong giao dịch `tx` bằng đúng các hàm ghi của gia phả. Quyền tính
   * lại trên cây sau từng bước (thêm con cho người vừa thêm vẫn đúng phạm vi nhánh). Thao tác
   * lỗi được bỏ qua (savepoint) và ghi lại lý do; thao tác dựa trên nó cũng bị bỏ.
   * `skip`: thao tác đã biết là không ghi được (từ dữ liệu cây).
   */
  async replay(
    tx: Prisma.TransactionClient,
    treeId: string,
    userId: string,
    ops: DraftOp[],
    effect: WriteEffect,
    skip: ReadonlySet<string> = new Set(),
  ) {
    const ids = new Map<string, string>();
    const stale: ExternalStale = new Map();
    const errors = new Map<string, HttpException>();
    const fail = (op: DraftOp, reason: string, message: string) => stale.set(op.id, { reason, message });
    /** Id thật của một người hay quan hệ (người mới trong bản nháp: id vừa tạo). */
    const resolve = (id: string | null | undefined) =>
      id === null || id === undefined ? id : isDraftId(id) ? ids.get(id) : id;

    for (const [index, op] of ops.entries()) {
      if (skip.has(op.id)) continue;
      const refs = refsOf(op);
      if (refs.some((id) => isDraftId(id) && !ids.has(id))) {
        fail(op, "DEPENDS_ON_FAILED", "Thao tác này dựa trên một thao tác khác không ghi được");
        continue;
      }
      const savepoint = `draft_op_${index}`;
      await tx.$executeRawUnsafe(`SAVEPOINT ${savepoint}`);
      try {
        const access = await this.access.load(treeId, userId, tx);
        await this.applyOne(tx, access, op, resolve, ids, effect);
        await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${savepoint}`);
      } catch (error) {
        await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        if (error instanceof HttpException) {
          const body = error.getResponse() as { code?: string; message?: string | string[] };
          const message = Array.isArray(body.message) ? body.message.join(". ") : body.message;
          fail(op, body.code ?? "FAILED", message ?? "Không ghi được thao tác này");
          errors.set(op.id, error);
        } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
          fail(op, "FAILED", "Không ghi được thao tác này vì dữ liệu gia phả đã thay đổi");
        } else throw error;
      }
    }
    return { ids, stale, errors };
  }

  private async applyOne(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    op: DraftOp,
    resolve: (id: string | null | undefined) => string | null | undefined,
    ids: Map<string, string>,
    effect: WriteEffect,
  ) {
    switch (op.kind) {
      case "PERSON_CREATE": {
        const relation = op.person.relation
          ? {
              ...op.person.relation,
              anchorPersonId: resolve(op.person.relation.anchorPersonId)!,
              otherParentId: resolve(op.person.relation.otherParentId) ?? null,
            }
          : null;
        const id = await this.trees.createPersonTx(
          tx,
          access,
          { ...op.person, relation } as CreatePersonDto,
          effect,
        );
        ids.set(draftId(op.ref), id);
        return;
      }
      case "PERSON_UPDATE":
        return this.trees.updatePersonTx(tx, access, op.personId, op.changes as UpdatePersonDto, effect);
      case "PERSON_DELETE":
        return this.trees.deletePersonTx(tx, access, op.personId, op.mode ?? undefined, effect);
      case "REL_CREATE": {
        const created = await this.trees.createRelationshipTx(
          tx,
          access,
          {
            ...op.relationship,
            fromPersonId: resolve(op.relationship.fromPersonId)!,
            toPersonId: resolve(op.relationship.toPersonId)!,
          } as CreateRelationshipDto,
          effect,
        );
        ids.set(draftId(op.ref), created.id);
        return;
      }
      case "REL_UPDATE": {
        const changes = { ...op.changes } as UpdateRelationshipDto;
        if (changes.fromPersonId) changes.fromPersonId = resolve(changes.fromPersonId)!;
        if (changes.toPersonId) changes.toPersonId = resolve(changes.toPersonId)!;
        await this.trees.updateRelationshipTx(tx, access, op.relationshipId, changes, effect);
        return;
      }
      case "REL_DELETE":
        return this.trees.deleteRelationshipTx(tx, access, op.relationshipId, op.mode ?? undefined, effect);
    }
  }

  /** Gia phả cần kiểm tra quy tắc: gia phả này và mọi gia phả có hồ sơ bị sửa. */
  async ruleTreeIds(db: Prisma.TransactionClient, treeId: string, ops: DraftOp[]) {
    const updated = ops.flatMap((op) => (op.kind === "PERSON_UPDATE" ? [op.personId] : []));
    return [...new Set([treeId, ...(updated.length ? await treesOfPersons(db, updated) : [])])];
  }

  /**
   * Ghi thử cả bản nháp trên cây hiện tại rồi rollback: thao tác nào không ghi được, lý do,
   * và vi phạm quy tắc mới của cả bản nháp.
   */
  async dryRun(treeId: string, userId: string, ops: DraftOp[], base: BaseTree): Promise<DryRun> {
    const overlay = applyOps(base, ops);
    const known = new Map(
      overlay.changes.ops
        .filter((status) => status.state === "STALE")
        .map((status) => [status.opId, { reason: status.reason!, message: status.message! }]),
    );
    if (!ops.length) return { stale: known, errors: new Map(), violations: [] };
    try {
      await this.prisma.$transaction(async (tx) => {
        const treeIds = await this.ruleTreeIds(tx, treeId, ops);
        const { result, violations } = await collectRuleViolations(tx, treeIds, () =>
          this.replay(tx, treeId, userId, ops, newWriteEffect(), new Set(known.keys())),
        );
        throw new Rollback({ result, violations });
      }, TX_OPTIONS);
    } catch (error) {
      if (!(error instanceof Rollback)) throw error;
      const { result, violations } = error.value as {
        result: Awaited<ReturnType<ChangeSetsService["replay"]>>;
        violations: RuleViolationView[];
      };
      return { stale: new Map([...known, ...result.stale]), errors: result.errors, violations };
    }
    throw new Error("unreachable");
  }

  // ── Soạn ────────────────────────────────────────────────────────────

  /**
   * Thêm thao tác vào bản nháp (tạo bản nháp nếu chưa có). Thao tác vừa thêm hoặc vừa sửa không
   * ghi thử được thì báo lỗi ngay và không lưu. Cảnh báo quy tắc mới cần `acceptWarnings`.
   */
  async compose(
    treeId: string,
    userId: string,
    build: (ops: DraftOp[], base: BaseTree, access: TreeAccess) => { ops: DraftOp[]; createdId: string | null },
    acceptWarnings?: boolean,
  ): Promise<DraftMutationResponse> {
    const access = await this.access.load(treeId, userId);
    const draft = await this.openDraft(treeId, userId);
    if (draft?.status === "PENDING") throw draftLocked();
    const oldOps = draft?.ops.map(opFromStored) ?? [];
    const base = await loadBaseTree(this.prisma, treeId);
    const { ops, createdId } = build(oldOps, base, access);
    if (ops.length > DRAFT_MAX_OPS)
      throw new BadRequestException({
        code: "DRAFT_TOO_LARGE",
        message: `Mỗi bản nháp tối đa ${DRAFT_MAX_OPS} thay đổi. Hãy xuất bản hoặc gửi duyệt bớt rồi soạn tiếp`,
      });
    const renumbered = ops.map((op, index) => ({ ...op, seq: index + 1 }));
    const dry = await this.dryRun(treeId, userId, renumbered, base);

    // Thao tác vừa thêm hoặc vừa sửa phải ghi được; thao tác cũ hỏng do cây đổi thì vẫn giữ.
    const before = new Map(oldOps.map((op) => [op.id, op]));
    const touched = renumbered.filter((op) => {
      const previous = before.get(op.id);
      return !previous || !sameValue(storedOp(previous), storedOp(op));
    });
    for (const op of touched) {
      const error = dry.errors.get(op.id);
      if (error) throw error;
      const stale = dry.stale.get(op.id);
      if (stale) throw new BadRequestException({ code: stale.reason, message: stale.message });
    }
    // Chỉ hỏi về vi phạm quy tắc mới do lần sửa này gây ra.
    if (dry.violations.length) {
      const previous = oldOps.length
        ? new Set((await this.dryRun(treeId, userId, oldOps, base)).violations.map(violationKey))
        : new Set<string>();
      assertRuleViolations(
        dry.violations.filter((violation) => !previous.has(violationKey(violation))),
        acceptWarnings,
      );
    }

    const saved = await this.save(treeId, userId, draft, renumbered);
    return {
      draft: saved ? await this.summary(saved, renumbered, base, dry) : null,
      createdId,
    };
  }

  /** Lưu danh sách thao tác (thay toàn bộ). Bản nháp rỗng thì xóa luôn. */
  private async save(
    treeId: string,
    userId: string,
    draft: (ChangeSet & { ops: unknown[] }) | null,
    ops: DraftOp[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (draft) {
        // Khóa bản nháp; người khác (hoặc tab khác) vừa sửa thì yêu cầu thử lại.
        const [locked] = await tx.$queryRaw<Array<{ updatedAt: Date; status: string }>>`
          SELECT "updatedAt", "status"::text AS "status" FROM "ChangeSet" WHERE "id" = ${draft.id} FOR UPDATE`;
        if (!locked || locked.status !== "DRAFT") throw draftLocked();
        if (locked.updatedAt.getTime() !== draft.updatedAt.getTime())
          throw new ConflictException({
            code: "DRAFT_CHANGED",
            message: "Bản nháp vừa được sửa ở nơi khác. Hãy tải lại rồi thử lại",
          });
        await tx.changeOp.deleteMany({ where: { changeSetId: draft.id } });
        if (!ops.length) {
          await tx.changeSet.delete({ where: { id: draft.id } });
          return null;
        }
      }
      if (!ops.length) return null;
      const changeSet = draft
        ? await tx.changeSet.update({ where: { id: draft.id }, data: { updatedAt: new Date() } })
        : await tx.changeSet.create({ data: { treeId, authorId: userId } }).catch((error: unknown) => {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
              throw new ConflictException({
                code: "DRAFT_CHANGED",
                message: "Bản nháp vừa được tạo ở nơi khác. Hãy tải lại rồi thử lại",
              });
            throw error;
          });
      await tx.changeOp.createMany({
        data: ops.map((op) => ({
          id: op.id,
          changeSetId: changeSet.id,
          seq: op.seq,
          ...storedOp(op),
          payload: storedOp(op).payload as Prisma.InputJsonValue,
          base: (storedOp(op).base ?? Prisma.DbNull) as Prisma.InputJsonValue,
        })),
      });
      return changeSet;
    });
  }

  /** Một thao tác người dùng vừa làm trên giao diện. */
  addIntent(treeId: string, userId: string, intent: DraftIntent, acceptWarnings?: boolean) {
    return this.compose(
      treeId,
      userId,
      (ops, base) =>
        composeOp(ops, intent, {
          base,
          newRef: () => randomUUID().slice(0, 12),
          make: (body) => ({ ...body, id: randomUUID(), seq: 0 }) as DraftOp,
          replace: (op, body) => ({ ...body, id: op.id, seq: op.seq }) as DraftOp,
        }),
      acceptWarnings,
    );
  }

  createPerson(treeId: string, userId: string, body: CreatePersonDto) {
    return this.addIntent(
      treeId,
      userId,
      { kind: "PERSON_CREATE", person: withoutWarnings(body) as DraftPersonInput },
      body.acceptWarnings,
    );
  }

  updatePerson(treeId: string, userId: string, personId: string, body: UpdatePersonDto) {
    return this.addIntent(
      treeId,
      userId,
      { kind: "PERSON_UPDATE", personId, changes: withoutWarnings(body) },
      body.acceptWarnings,
    );
  }

  deletePerson(treeId: string, userId: string, personId: string, mode?: DeletionMode) {
    return this.addIntent(treeId, userId, { kind: "PERSON_DELETE", personId, mode: mode ?? null });
  }

  createRelationship(treeId: string, userId: string, body: CreateRelationshipDto) {
    return this.addIntent(
      treeId,
      userId,
      { kind: "REL_CREATE", relationship: withoutWarnings(body) as DraftRelationshipInput },
      body.acceptWarnings,
    );
  }

  updateRelationship(treeId: string, userId: string, relationshipId: string, body: UpdateRelationshipDto) {
    return this.addIntent(
      treeId,
      userId,
      { kind: "REL_UPDATE", relationshipId, changes: withoutWarnings(body) },
      body.acceptWarnings,
    );
  }

  deleteRelationship(treeId: string, userId: string, relationshipId: string, mode?: DeletionMode) {
    return this.addIntent(treeId, userId, { kind: "REL_DELETE", relationshipId, mode: mode ?? null });
  }

  /**
   * Nhập nhiều người từ tài liệu vào bản nháp: xếp thứ tự như lần nhập ghi thẳng (`planImport`,
   * tính trên cây đã chồng bản nháp), rồi đổi thành các thao tác thêm người và thêm quan hệ.
   */
  importPeople(treeId: string, userId: string, body: TreeImportDto) {
    return this.compose(
      treeId,
      userId,
      (ops, base, access) => {
        const overlay = applyOps(base, ops);
        const overlayAccess = new TreeAccess(
          access.membership,
          new TreeGraph(
            overlay.persons.keys(),
            [...overlay.edges.values()].map((edge) => ({
              typeCode: edge.type,
              fromPersonId: edge.fromPersonId,
              toPersonId: edge.toPersonId,
            })),
          ),
          access.grants,
          access.mapped,
          access.mappedHere,
        );
        const names = new Map(
          [...overlay.persons.values()].map((person) => [person.id, String(person.fullName)]),
        );
        const plan = planImport(overlayAccess, body, names);
        const idOf = new Map(plan.existing);
        let current = ops;
        const add = (intent: DraftIntent) => {
          const result = composeOp(current, intent, {
            base,
            newRef: () => randomUUID().slice(0, 12),
            make: (opBody: DraftOpBody) => ({ ...opBody, id: randomUUID(), seq: 0 }) as DraftOp,
            replace: (op, opBody) => ({ ...opBody, id: op.id, seq: op.seq }) as DraftOp,
          });
          current = result.ops;
          return result.createdId;
        };
        const attached = new Set<number>();
        for (const [index, step] of plan.steps.entries()) {
          if (step.kind !== "person") continue;
          const profile = plan.profiles.get(step.ref)!;
          // Người không phải trưởng họ: người mới luôn đi liền với quan hệ gắn họ vào cây.
          const next = plan.steps[index + 1];
          const link =
            !access.isOwner && next?.kind === "relationship" ? plan.relationships[next.index]! : null;
          let relation: DraftPersonInput["relation"] = null;
          if (link && next?.kind === "relationship") {
            attached.add(next.index);
            const anchorRef = link.fromRef === step.ref ? link.toRef : link.fromRef;
            const anchorPersonId = idOf.get(anchorRef)!;
            relation =
              link.type === "SPOUSE"
                ? {
                    kind: "SPOUSE",
                    anchorPersonId,
                    marriageStatus: link.marriageStatus,
                    marriageOrder: link.marriageOrder,
                  }
                : link.toRef === step.ref
                  ? {
                      kind: "CHILD",
                      anchorPersonId,
                      parentKind: link.parentKind,
                      birthOrder: plan.childOrder.get(step.ref) ?? null,
                    }
                  : { kind: "PARENT", anchorPersonId, parentKind: link.parentKind };
          }
          const createdId = add({
            kind: "PERSON_CREATE",
            person: { ...profile, relation } as DraftPersonInput,
          });
          idOf.set(step.ref, createdId!);
        }
        for (const step of plan.steps) {
          if (step.kind !== "relationship" || attached.has(step.index)) continue;
          const relationship = plan.relationships[step.index]!;
          const parentChild = relationship.type === "PARENT_CHILD";
          add({
            kind: "REL_CREATE",
            relationship: {
              type: relationship.type,
              fromPersonId: idOf.get(relationship.fromRef)!,
              toPersonId: idOf.get(relationship.toRef)!,
              parentKind: relationship.parentKind,
              birthOrder: parentChild ? (plan.childOrder.get(relationship.toRef) ?? null) : null,
              marriageStatus: relationship.marriageStatus,
              marriageOrder: relationship.marriageOrder,
            },
          });
        }
        return { ops: current, createdId: null };
      },
      body.acceptWarnings === true,
    );
  }

  /** Bỏ một thao tác (và mọi thao tác dựa trên người hay quan hệ mới do nó tạo). */
  async removeOps(treeId: string, userId: string, opIds: string[]) {
    return this.compose(treeId, userId, (ops) => {
      const removing = new Set(ops.filter((op) => opIds.includes(op.id)));
      if (removing.size !== new Set(opIds).size)
        throw new NotFoundException({ code: "DRAFT_OP_NOT_FOUND", message: "Không tìm thấy thay đổi này trong bản nháp" });
      return { ops: withoutOps(ops, removing), createdId: null };
    }, true);
  }

  // ── Xuất bản, gửi duyệt, rút lại ─────────────────────────────────────

  /**
   * Ghi bản nháp vào cây trong một giao dịch có khóa gia phả (các lần ghi bản nháp trên cùng
   * gia phả chạy lần lượt). Thao tác nào không ghi được thì không ghi gì. Có thay đổi đè lên
   * thay đổi của người khác thì cần `acceptConflicts`; cảnh báo quy tắc cần `acceptWarnings`.
   * Ghi lịch sử với mã lô là id bản nháp. Dùng cho tự xuất bản và trưởng họ duyệt.
   */
  async apply(
    changeSetId: string,
    expectedStatus: "DRAFT" | "PENDING",
    options: {
      approvedById?: string | null;
      note?: string | null;
      acceptWarnings?: boolean;
      acceptConflicts?: boolean;
    },
  ) {
    const effect = newWriteEffect();
    const changeSet = await this.prisma.$transaction(async (tx) => {
      const found = await tx.changeSet.findUnique({ where: { id: changeSetId } });
      if (!found) throw new NotFoundException({ code: "DRAFT_NOT_FOUND", message: "Không tìm thấy bản nháp" });
      const { treeId, authorId } = found;
      await tx.$queryRaw`SELECT "id" FROM "FamilyTree" WHERE "id" = ${treeId} FOR UPDATE`;
      const [locked] = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text AS "status" FROM "ChangeSet" WHERE "id" = ${changeSetId} FOR UPDATE`;
      if (locked?.status !== expectedStatus)
        throw new ConflictException({
          code: "DRAFT_STATUS_CHANGED",
          message: "Bản nháp vừa thay đổi trạng thái. Hãy tải lại trang",
        });
      const ops = (
        await tx.changeOp.findMany({ where: { changeSetId }, orderBy: { seq: "asc" } })
      ).map(opFromStored);
      if (!ops.length)
        throw new BadRequestException({ code: "DRAFT_EMPTY", message: "Bản nháp chưa có thay đổi nào" });

      // Kiểm tra lại trên cây lúc này (người khác có thể vừa sửa).
      const base = await loadBaseTree(tx, treeId);
      const overlay = applyOps(base, ops);
      if (overlay.changes.ops.some((status) => status.state === "STALE")) throw draftStale();
      const conflicts = overlay.changes.ops.filter((status) => status.state === "SOFT_CONFLICT");
      if (conflicts.length && !options.acceptConflicts)
        throw new ConflictException({
          code: "DRAFT_CONFLICTS",
          message:
            "Một số trường đã được người khác sửa sau khi soạn bản nháp. Ghi bản nháp sẽ thay các giá trị đó",
          conflicts: conflicts.flatMap((status) =>
            status.conflicts.map((conflict) => ({ ...conflict, opId: status.opId, label: status.label })),
          ),
        });

      const treeIds = await this.ruleTreeIds(tx, treeId, ops);
      const { result, violations } = await collectRuleViolations(tx, treeIds, () =>
        this.replay(tx, treeId, authorId, ops, effect),
      );
      if (result.stale.size) {
        const [first] = result.errors.values();
        if (first && result.errors.size === result.stale.size && result.stale.size === 1) throw first;
        throw draftStale();
      }
      assertRuleViolations(violations, options.acceptWarnings);

      const author = await tx.membership.findUnique({
        where: { treeId_userId: { treeId, userId: authorId } },
        select: { role: true },
      });
      await recordTreeChanges(tx, { treeId, userId: authorId, role: author?.role ?? "GUEST" }, effect.changes, {
        source: options.approvedById ? "APPROVED" : "PUBLISHED",
        batchId: changeSetId,
        approvedById: options.approvedById ?? null,
        note: options.note ?? found.note,
      });
      return tx.changeSet.update({
        where: { id: changeSetId },
        data: {
          status: "APPLIED",
          appliedAt: new Date(),
          decidedById: options.approvedById ?? null,
          decidedAt: options.approvedById ? new Date() : null,
          decisionNote: null,
          ...(options.note !== undefined ? { note: options.note } : {}),
        },
      });
    }, TX_OPTIONS);
    const authorAccess = await this.access.load(changeSet.treeId, changeSet.authorId);
    await this.trees.afterWrite(authorAccess, effect);
    return { changeSet, changeCount: effect.changes.length };
  }

  /** Tự xuất bản bản nháp (tài khoản không bị bật chế độ duyệt). */
  async publish(
    treeId: string,
    userId: string,
    body: { note?: string | null; acceptWarnings?: boolean; acceptConflicts?: boolean },
  ) {
    const access = await this.access.load(treeId, userId);
    if (access.requiresApproval)
      throw forbidden(
        "APPROVAL_REQUIRED",
        "Thay đổi của bạn phải được trưởng họ duyệt. Hãy gửi duyệt bản nháp",
      );
    const draft = await this.openDraft(treeId, userId);
    if (!draft) throw new BadRequestException({ code: "DRAFT_EMPTY", message: "Bạn chưa có bản nháp nào" });
    if (draft.status === "PENDING") throw draftLocked();
    const { changeCount } = await this.apply(draft.id, "DRAFT", {
      note: body.note?.trim() || null,
      acceptWarnings: body.acceptWarnings,
      acceptConflicts: body.acceptConflicts,
    });
    return { success: true, changeSetId: draft.id, changeCount };
  }

  /** Gửi bản nháp cho trưởng họ duyệt (tài khoản bị bật chế độ duyệt). Khóa soạn cho tới khi rút lại. */
  async submit(treeId: string, userId: string, body: { note?: string | null }) {
    const access = await this.access.load(treeId, userId);
    if (!access.requiresApproval)
      throw new BadRequestException({
        code: "APPROVAL_NOT_REQUIRED",
        message: "Thay đổi của bạn không cần duyệt. Hãy xuất bản bản nháp",
      });
    const draft = await this.openDraft(treeId, userId);
    if (!draft || !draft.ops.length)
      throw new BadRequestException({ code: "DRAFT_EMPTY", message: "Bản nháp chưa có thay đổi nào" });
    if (draft.status === "PENDING") throw draftLocked();
    const ops = draft.ops.map(opFromStored);
    const base = await loadBaseTree(this.prisma, treeId);
    const dry = await this.dryRun(treeId, userId, ops, base);
    if (dry.stale.size) throw draftStale();
    assertRuleViolations(dry.violations.filter((violation) => violation.level === "ENFORCE"), true);
    const updated = await this.prisma.changeSet.updateMany({
      where: { id: draft.id, status: "DRAFT", updatedAt: draft.updatedAt },
      data: {
        status: "PENDING",
        submittedAt: new Date(),
        note: body.note?.trim() || null,
        decidedById: null,
        decidedAt: null,
        decisionNote: null,
      },
    });
    if (!updated.count)
      throw new ConflictException({
        code: "DRAFT_CHANGED",
        message: "Bản nháp vừa được sửa ở nơi khác. Hãy tải lại rồi thử lại",
      });
    await this.notifyOwner(treeId, userId, draft.id, ops.length);
    return this.getDraft(treeId, userId);
  }

  /** Rút bản nháp đang chờ duyệt về để sửa tiếp. */
  async withdraw(treeId: string, userId: string) {
    await this.access.membership(treeId, userId);
    const draft = await this.openDraft(treeId, userId);
    if (!draft || draft.status !== "PENDING")
      throw new BadRequestException({ code: "DRAFT_NOT_PENDING", message: "Bản nháp không ở trạng thái chờ duyệt" });
    await this.prisma.changeSet.updateMany({
      where: { id: draft.id, status: "PENDING" },
      data: { status: "DRAFT", submittedAt: null },
    });
    // Thông báo cũ cho trưởng họ không còn cần xử lý.
    await this.prisma.notification.updateMany({
      where: { actionUrl: changeRequestUrl(treeId, draft.id), readAt: null },
      data: { readAt: new Date() },
    });
    return this.getDraft(treeId, userId);
  }

  private async notifyOwner(treeId: string, authorId: string, changeSetId: string, count: number) {
    const [owner, tree, author] = await Promise.all([
      this.prisma.membership.findFirst({ where: { treeId, role: "OWNER" }, select: { userId: true } }),
      this.prisma.familyTree.findUnique({ where: { id: treeId }, select: { name: true } }),
      this.prisma.user.findUnique({ where: { id: authorId }, select: { name: true } }),
    ]);
    if (!owner) return;
    await this.prisma.notification.create({
      data: {
        userId: owner.userId,
        type: "FAMILY_TREE_CHANGE_REQUEST",
        sourceType: "FAMILY_TREE",
        sourceName: tree?.name ?? "Gia phả",
        title: `${author?.name ?? "Một thành viên"} gửi ${count} thay đổi chờ duyệt`,
        message: "Mở để xem các thay đổi trên cây và duyệt hoặc từ chối.",
        actionUrl: changeRequestUrl(treeId, changeSetId),
      },
    });
  }

  /** Hủy cả bản nháp (chỉ khi đang soạn). */
  async discard(treeId: string, userId: string) {
    await this.access.membership(treeId, userId);
    const draft = await this.openDraft(treeId, userId);
    if (!draft) return { success: true };
    if (draft.status === "PENDING") throw draftLocked();
    await this.prisma.changeSet.delete({ where: { id: draft.id } });
    return { success: true };
  }
}

/** Các id người mà thao tác cần (để biết thao tác dựa trên người mới nào). */
function refsOf(op: DraftOp): string[] {
  switch (op.kind) {
    case "PERSON_CREATE":
      return [op.person.relation?.anchorPersonId, op.person.relation?.otherParentId].filter(
        (id): id is string => Boolean(id),
      );
    case "REL_CREATE":
      return [op.relationship.fromPersonId, op.relationship.toPersonId];
    case "REL_UPDATE":
      return [op.changes.fromPersonId, op.changes.toPersonId].filter((id): id is string => Boolean(id));
    default:
      return [];
  }
}
