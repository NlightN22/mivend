import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import { DISTRIBUTION_MODEL_KIND } from './distribution-plan-rules';
import { planModelKindCode } from './plan-model-kind';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanPart } from './entities/sales-plan-part.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { isCompanyPlan } from './company-plan-rules';
import { lineAccess } from './line-scope';
import { blockMessage } from './part-block-message';
import { sharedAnchors, lockedLines, partKindOf, submitBlock, toPartLine } from './part-rules';
import { AllocationReserveService } from './allocation-reserve.service';
import { PlanPartRequestPort } from './plan-part-request.port';
import type { SalesPlanPartDto } from './sales-plan-api.types';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanNamesService, subjectKey } from './sales-plan-names.service';
import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { SalesPlanScopeService, accessOf, type PlanScope } from './sales-plan-scope.service';
import { SalesPlanTerritoryService } from './sales-plan-territory.service';
import { planLockKey } from './sales-plan.service';
import { assertNoWeightPart } from './weight-kpi';
import { PLAN_LINE_CEILING, planPartNumber, type PlanPartStatus } from './types';

const PARTS_CEILING = 20_000;

// Parts are submitted one by one by whoever answers for the anchor line; their status moves only from the approvals results.
@Injectable()
export class SalesPlanPartService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly lines: SalesPlanLinesService,
        private readonly names: SalesPlanNamesService,
        private readonly port: PlanPartRequestPort,
        private readonly acks: SalesPlanRangeAckService,
        private readonly territories: SalesPlanTerritoryService,
        private readonly reserves: AllocationReserveService,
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
        const partLines = all.map(toPartLine);
        const shared = sharedAnchors(partLines);
        const anchors = view.shown.filter(
            line =>
                partKindOf(line.kind) !== null &&
                (shared.get(line.id as number) ?? line.id) === line.id,
        );
        const names = await this.names.subjects(ctx, anchors);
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
                // A distribution part is the whole plan: its first line's name would mislead.
                anchorName:
                    line.kind === 'distribution'
                        ? null
                        : (names.get(subjectKey(line.kind, line.subjectId)) ?? null),
                topLevel: line.parentLineId === null,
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
        const id = await this.anchorOf(ctx, anchor);
        const part = (await this.list(ctx, anchor.versionId, true)).find(
            item => item.anchorLineId === String(id),
        );
        if (!part) throw new EntityNotFoundError('SalesPlanLine', String(anchorLineId));
        return part;
    }

    private async anchorOf(ctx: RequestContext, line: SalesPlanLine): Promise<number> {
        if (line.kind !== 'company' && line.kind !== 'distribution') return line.id as number;
        const { versionId, kind, subjectId } = line;
        const peers = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId, kind, ...(kind === 'company' && { subjectId }) } },
            PLAN_LINE_CEILING,
        );
        return sharedAnchors(peers.map(toPartLine)).get(line.id as number) as number;
    }

    // Submits the part of the caller's own anchor line; sending it twice is one request, not two.
    async submit(
        ctx: RequestContext,
        anchorLineId: number,
        acknowledged: readonly string[] = [],
    ): Promise<number> {
        const scope = await this.scopes.resolve(ctx);
        const anchor = await this.connection
            .getRepository(ctx, SalesPlanLine)
            .findOneBy({ id: anchorLineId });
        if (!anchor) throw new EntityNotFoundError('SalesPlanLine', String(anchorLineId));
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: anchor.versionId });
        return withAggregateLock(this.connection, ctx, planLockKey(version.planId), async txCtx =>
            this.submitLocked(
                txCtx,
                scope,
                anchor.versionId,
                await this.anchorOf(txCtx, anchor),
                acknowledged,
            ),
        );
    }

    // The whole-plan submit: the department package of every top line the caller owns.
    async submitVersion(
        ctx: RequestContext,
        versionId: number,
        acknowledged: readonly string[] = [],
    ): Promise<void> {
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
            const shared = sharedAnchors(tops.map(toPartLine));
            const roots = tops.filter(
                line =>
                    line.parentLineId === null &&
                    (shared.get(line.id as number) ?? line.id) === line.id,
            );
            if (roots.length === 0) throw new UserInputError('An empty plan cannot be submitted');
            const approved = await findBounded(
                this.connection.getRepository(txCtx, SalesPlanPart),
                { where: { versionId, status: 'approved' } },
                PARTS_CEILING,
            );
            const done = new Set(approved.map(part => part.anchorLineId));
            // Approved parts stay as they are, so the returned ones can go up again.
            for (const root of roots.filter(line => !done.has(line.id as number)))
                await this.submitLocked(txCtx, scope, versionId, root.id as number, acknowledged);
        });
    }

    private async submitLocked(
        ctx: RequestContext,
        scope: PlanScope,
        versionId: number,
        anchorLineId: number,
        acknowledged: readonly string[],
    ): Promise<number> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        if (!scope.callerErpId || !scope.administratorId) {
            throw new UserInputError('Your account has no ERP user id to submit with');
        }
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        // Company and distribution plans are company-wide data: only that scope sends them up.
        const modelKind = await planModelKindCode(this.connection, ctx, plan.id as number);
        if (
            (isCompanyPlan(modelKind) || modelKind === DISTRIBUTION_MODEL_KIND) &&
            scope.kind !== 'all'
        ) {
            throw new EntityNotFoundError('SalesPlanLine', String(anchorLineId));
        }
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId } },
            PLAN_LINE_CEILING,
        );
        assertNoWeightPart(version.snapshot?.kpis, lines);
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
        await this.reserves.assertReconciled(ctx, version, plan, lines, anchorLineId);
        if (rows.length === 0) await this.territories.assertUnchanged(ctx, plan, version);
        if (anchor.parentLineId === null)
            await this.acks.acknowledge(ctx, plan, version, acknowledged);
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
}
