import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanPart } from './entities/sales-plan-part.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { lineAccess } from './line-scope';
import {
    lockedLines,
    partKindOf,
    submitBlock,
    type PartLine,
    type SubmitBlock,
} from './part-rules';
import { PlanPartRequestPort } from './plan-part-request.port';
import type { SalesPlanPartDto } from './sales-plan-api.types';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanNamesService, subjectKey } from './sales-plan-names.service';
import { SalesPlanScopeService, accessOf, type PlanScope } from './sales-plan-scope.service';
import { planLockKey } from './sales-plan.service';
import {
    PLAN_LINE_CEILING,
    planPartNumber,
    type DecisionOutcome,
    type PlanPartStatus,
} from './types';

const PARTS_CEILING = 20_000;
const MAX_COMMENT = 2_000;

export type PartDecisionResult =
    | { applied: true }
    | { applied: false; reason: 'not-submitted' | 'stale-revision' | 'cancelled' };

const toPartLine = (line: SalesPlanLine): PartLine => ({
    id: line.id as number,
    parentLineId: line.parentLineId,
    kind: line.kind,
});

// Parts are submitted one by one by whoever answers for the anchor line; their status moves only from the approvals results.
@Injectable()
export class SalesPlanPartService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly lines: SalesPlanLinesService,
        private readonly names: SalesPlanNamesService,
        private readonly lifecycle: SalesPlanLifecycleService,
        private readonly port: PlanPartRequestPort,
    ) {}

    async hasParts(
        ctx: RequestContext,
        versionId: number,
        statuses?: readonly PlanPartStatus[],
    ): Promise<boolean> {
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanPart),
            { where: { versionId } },
            PARTS_CEILING,
        );
        return rows.some(row => !statuses || statuses.includes(row.status));
    }

    // The ids of the lines a submitted or approved part has locked.
    async lockedLineIds(
        ctx: RequestContext,
        versionId: number,
        lines: readonly SalesPlanLine[],
    ): Promise<Set<number>> {
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanPart),
            { where: { versionId } },
            PARTS_CEILING,
        );
        return lockedLines(lines.map(toPartLine), rows);
    }

    // Every part the caller may see: the stored ones and the anchors still waiting for a first submit.
    async list(
        ctx: RequestContext,
        versionId: number,
        mayEdit: boolean,
    ): Promise<SalesPlanPartDto[]> {
        const view = await this.lines.visibleLines(ctx, versionId);
        if (!view) return [];
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanPart),
            { where: { versionId } },
            PARTS_CEILING,
        );
        const byAnchor = new Map(rows.map(row => [row.anchorLineId, row]));
        const all = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId } },
            PLAN_LINE_CEILING,
        );
        const anchors = view.shown.filter(line => partKindOf(line.kind) !== null);
        const names = await this.names.subjects(ctx, anchors);
        const partLines = all.map(toPartLine);
        const statusOf = (id: number): PlanPartStatus | null => byAnchor.get(id)?.status ?? null;
        return anchors.map(line => {
            const row = byAnchor.get(line.id as number);
            const block = mayEdit
                ? submitBlock({
                      lines: partLines,
                      anchorLineId: line.id as number,
                      owned: view.access.owned.has(line.id as number),
                      versionIsDraft: view.version.status === 'draft',
                      statusOf,
                  })
                : 'NOT_OWNER';
            return {
                id: row ? String(row.id) : null,
                uuid: row?.uuid ?? null,
                number: row?.number ?? null,
                versionId: String(versionId),
                anchorLineId: String(line.id),
                kind: partKindOf(line.kind) as SalesPlanPartDto['kind'],
                anchorSubjectId: line.subjectId,
                anchorName: names.get(subjectKey(line.kind, line.subjectId)) ?? null,
                revision: row?.revision ?? 0,
                status: row?.status ?? 'draft',
                submittedAt: row?.submittedAt ?? null,
                decidedAt: row?.decidedAt ?? null,
                returnComment: row?.returnComment ?? null,
                canSubmit: block === null || block === 'SUBMITTED',
                blockedReason: block === 'SUBMITTED' ? null : block,
            };
        });
    }

    // The part of one anchor line as the caller sees it, for the answer to a submit.
    async partOf(ctx: RequestContext, anchorLineId: number): Promise<SalesPlanPartDto> {
        const anchor = await this.connection
            .getRepository(ctx, SalesPlanLine)
            .findOneByOrFail({ id: anchorLineId });
        const part = (await this.list(ctx, anchor.versionId, true)).find(
            item => item.anchorLineId === String(anchorLineId),
        );
        if (!part) throw new EntityNotFoundError('SalesPlanLine', String(anchorLineId));
        return part;
    }

    // Submits the part of the caller's own anchor line; sending it twice is one request, not two.
    async submit(ctx: RequestContext, anchorLineId: number): Promise<number> {
        const anchor = await this.connection
            .getRepository(ctx, SalesPlanLine)
            .findOneBy({ id: anchorLineId });
        if (!anchor) throw new EntityNotFoundError('SalesPlanLine', String(anchorLineId));
        const scope = await this.scopes.resolve(ctx);
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: anchor.versionId });
        return withAggregateLock(this.connection, ctx, planLockKey(version.planId), txCtx =>
            this.submitLocked(txCtx, scope, anchor.versionId, anchorLineId),
        );
    }

    // The whole-plan submit: the department package of every top line the caller owns.
    async submitVersion(ctx: RequestContext, versionId: number): Promise<void> {
        const scope = await this.scopes.resolve(ctx);
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!version) throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        await withAggregateLock(this.connection, ctx, planLockKey(version.planId), async txCtx => {
            const tops = await findBounded(
                this.connection.getRepository(txCtx, SalesPlanLine),
                { where: { versionId }, order: { id: 'ASC' } },
                PLAN_LINE_CEILING,
            );
            const roots = tops.filter(line => line.parentLineId === null);
            if (roots.length === 0) throw new UserInputError('An empty plan cannot be submitted');
            for (const root of roots)
                await this.submitLocked(txCtx, scope, versionId, root.id as number);
        });
    }

    private async submitLocked(
        ctx: RequestContext,
        scope: PlanScope,
        versionId: number,
        anchorLineId: number,
    ): Promise<number> {
        if (!scope.callerErpId || !scope.administratorId) {
            throw new UserInputError('Your account has no ERP user id to submit with');
        }
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId } },
            PLAN_LINE_CEILING,
        );
        const access = lineAccess(
            lines.map(line => ({ ...toPartLine(line), subjectId: line.subjectId })),
            accessOf(scope, plan),
        );
        if (!access.visible.has(anchorLineId)) {
            throw new EntityNotFoundError('SalesPlanLine', String(anchorLineId));
        }
        const repo = this.connection.getRepository(ctx, SalesPlanPart);
        const rows = await findBounded(repo, { where: { versionId } }, PARTS_CEILING);
        const byAnchor = new Map(rows.map(row => [row.anchorLineId, row]));
        const block = submitBlock({
            lines: lines.map(toPartLine),
            anchorLineId,
            owned: access.owned.has(anchorLineId),
            versionIsDraft: version.status === 'draft',
            statusOf: id => byAnchor.get(id)?.status ?? null,
        });
        const existing = byAnchor.get(anchorLineId);
        if (block === 'SUBMITTED') return existing?.id as number;
        if (block === 'NOT_OWNER') throw new ForbiddenError();
        if (block) throw new UserInputError(blockMessage(block));
        const anchor = lines.find(line => line.id === anchorLineId) as SalesPlanLine;
        const part =
            existing ??
            new SalesPlanPart({
                planId: plan.id as number,
                versionId,
                anchorLineId,
                ordinal: rows.length + 1,
                number: planPartNumber(plan.number, version.versionNumber, rows.length + 1),
                kind: partKindOf(anchor.kind) as SalesPlanPart['kind'],
                revision: 0,
            });
        part.revision += 1;
        part.status = 'submitted';
        part.submittedByAdministratorId = scope.administratorId;
        part.submittedAt = new Date();
        part.decidedAt = null;
        part.decidedBy = null;
        part.returnComment = null;
        const saved = await repo.save(part);
        await this.port.enqueue(ctx, saved.id as number);
        return saved.id as number;
    }

    // A result of the approvals service: only a part that is waiting, in the revision that was sent, takes it.
    async applyDecision(
        ctx: RequestContext,
        input: {
            partId: number;
            revision: number;
            outcome: DecisionOutcome;
            comment: string | null;
            decidedBy: string;
        },
    ): Promise<PartDecisionResult> {
        const found = await this.connection
            .getRepository(ctx, SalesPlanPart)
            .findOneBy({ id: input.partId });
        if (!found) throw new EntityNotFoundError('SalesPlanPart', String(input.partId));
        return withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesPlanPart);
            const part = await repo.findOneByOrFail({ id: input.partId });
            if (part.status !== 'submitted') return { applied: false, reason: 'not-submitted' };
            if (part.revision !== input.revision)
                return { applied: false, reason: 'stale-revision' };
            if (input.outcome === 'cancelled') return { applied: false, reason: 'cancelled' };
            part.status = input.outcome;
            part.decidedAt = new Date();
            part.decidedBy = input.decidedBy.slice(0, 250);
            part.returnComment = input.comment ? input.comment.slice(0, MAX_COMMENT) : null;
            await repo.save(part);
            if (input.outcome === 'approved') await this.approveVersionIfComplete(txCtx, part);
            return { applied: true };
        });
    }

    // The plan version is approved when every top line has an approved department part.
    private async approveVersionIfComplete(
        ctx: RequestContext,
        part: SalesPlanPart,
    ): Promise<void> {
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: part.versionId } },
            PLAN_LINE_CEILING,
        );
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanPart),
            { where: { versionId: part.versionId } },
            PARTS_CEILING,
        );
        const approved = new Set(
            rows.filter(r => r.status === 'approved').map(r => r.anchorLineId),
        );
        const tops = lines.filter(line => line.parentLineId === null);
        if (!tops.every(top => approved.has(top.id as number))) return;
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: part.versionId });
        await this.lifecycle.submit(ctx, part.versionId, {
            method: 'manual',
            filters: {},
            baseline: null,
        });
        await this.lifecycle.applyDecision(ctx, {
            versionId: part.versionId,
            entityVersion: version.versionNumber,
            outcome: 'approved',
            decidedBy: 'external approvals',
        });
    }
}

function blockMessage(block: SubmitBlock): string {
    const messages: Record<SubmitBlock, string> = {
        NOT_ANCHOR: 'Only a department, head or manager line can be submitted',
        NOT_OWNER: 'Not your line',
        NOT_DRAFT: 'Only a draft plan can be submitted',
        SUBMITTED: 'The part is already submitted',
        APPROVED: 'The part is already approved',
        EMPTY: 'The part has no lines below its line',
        CHILDREN_NOT_APPROVED: 'The parts below must be approved first',
    };
    return messages[block];
}
