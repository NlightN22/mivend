import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import { AllocationHistoryService } from './allocation-history.service';
import {
    ALLOCATION_STALE,
    METRIC_NOT_ADDITIVE,
    RESERVE_NOT_ALLOWED,
    allocationRefusal,
    asRefusal,
} from './allocation-errors';
import { AllocationReserveService } from './allocation-reserve.service';
import { computeAllocation, sameDaysLastYear, type AllocationResult } from './allocation-rules';
import type { AllocationPreviewDto, AllocationRequest } from './allocation-types';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanAllocation } from './entities/sales-plan-allocation.entity';
import { validateLineTree } from './line-tree';
import { assertOpen, draftOf, isMinorUnits, subtreeOf } from './line-writer-helpers';
import { hierarchySummableKpis } from './plan-kpi-lines';
import type { SalesPlanVersionDto } from './sales-plan-api.types';
import { SalesPlanLineWriterService } from './sales-plan-line-writer.service';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanNamesService, subjectKey } from './sales-plan-names.service';
import type { PlanBasis } from './types';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

interface Prepared {
    preview: AllocationPreviewDto;
    parent: SalesPlanLine;
    children: SalesPlanLine[];
    result: AllocationResult;
}

// Allocation of a line to its children: the preview reads, the apply writes under the plan lock what the preview computed.
@Injectable()
export class SalesPlanAllocationService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly names: SalesPlanNamesService,
        private readonly history: AllocationHistoryService,
        private readonly reserves: AllocationReserveService,
        private readonly writer: SalesPlanLineWriterService,
    ) {}

    async preview(
        ctx: RequestContext,
        req: AllocationRequest,
        mayReadFact: boolean,
    ): Promise<AllocationPreviewDto> {
        return (await this.prepare(ctx, req, mayReadFact)).preview;
    }

    async apply(
        ctx: RequestContext,
        req: AllocationRequest,
        mayReadFact: boolean,
    ): Promise<SalesPlanVersionDto> {
        const prepared = await this.prepare(ctx, req, mayReadFact);
        return this.writer.inDraft(
            ctx,
            req.versionId,
            async ({ lines, access, locked, repo, ctx: txCtx }) => {
                const parent = lines.find(line => line.id === req.parentLineId);
                const children = lines.filter(line => line.parentLineId === req.parentLineId);
                const same =
                    parent?.amount === prepared.parent.amount &&
                    children.length === prepared.children.length &&
                    children.every(child => prepared.result.amounts.has(String(child.id)));
                if (!parent || !same) {
                    throw allocationRefusal(
                        ALLOCATION_STALE,
                        'The line or its children changed: preview the allocation again',
                    );
                }
                if (!access.attachable.has(req.parentLineId)) throw new ForbiddenError();
                for (const child of children) {
                    if (!access.writable.has(child.id as number)) throw new ForbiddenError();
                }
                assertOpen(locked, [req.parentLineId, ...children.map(c => c.id as number)]);
                for (const child of children) {
                    const amount = prepared.result.amounts.get(String(child.id)) as number;
                    child.targetAmount = amount;
                    child.amount = amount;
                }
                validateLineTree(lines.map(draftOf));
                await repo.save(children, { chunk: 1000 });
                const store = this.connection.getRepository(txCtx, SalesPlanAllocation);
                const row =
                    (await store.findOneBy({ parentLineId: req.parentLineId })) ??
                    new SalesPlanAllocation({
                        versionId: req.versionId,
                        parentLineId: req.parentLineId,
                    });
                row.method = req.method;
                row.reserveAmount = prepared.result.reserve;
                row.historyBasis = prepared.preview.historyBasis;
                row.historyFrom = prepared.preview.historyFrom;
                row.historyTo = prepared.preview.historyTo;
                await store.save(row);
            },
        );
    }

    private async prepare(
        ctx: RequestContext,
        req: AllocationRequest,
        mayReadFact: boolean,
    ): Promise<Prepared> {
        if (!isMinorUnits(req.reserveAmount)) throw new UserInputError('Invalid reserve');
        const view = await this.lines.visibleLines(ctx, req.versionId);
        const parent = view?.shown.find(line => line.id === req.parentLineId);
        if (!view || !parent)
            throw new EntityNotFoundError('SalesPlanLine', String(req.parentLineId));
        if (view.version.status !== 'draft') {
            throw new UserInputError('Only a draft version can be allocated');
        }
        if (!view.access.attachable.has(req.parentLineId) || parent.kind === 'partner') {
            throw new ForbiddenError();
        }
        if (!hierarchySummableKpis(view.version.snapshot).has(parent.metric)) {
            throw allocationRefusal(METRIC_NOT_ADDITIVE, 'Only a summable measure is allocated');
        }
        const children = view.shown.filter(line => line.parentLineId === req.parentLineId);
        for (const child of children) {
            if (!view.access.writable.has(child.id as number)) throw new ForbiddenError();
        }
        const reserveAllowed = await this.reserves.reserveAllowed(ctx, view.plan);
        if (req.reserveAmount > 0 && !reserveAllowed) {
            throw allocationRefusal(RESERVE_NOT_ALLOWED, 'The planning model has no reserve line');
        }
        const period = this.periodOf(req, view.plan.periodStart, view.plan.periodEnd);
        const basis: PlanBasis | null = period ? (req.historyBasis ?? view.version.basis) : null;
        const figures = await this.figures(
            ctx,
            req,
            view,
            parent,
            children,
            period,
            basis,
            mayReadFact,
        );
        let result: AllocationResult;
        try {
            result = computeAllocation({
                method: req.method,
                amount: parent.amount,
                reserve: req.reserveAmount,
                children: children.map(child => String(child.id)),
                figures,
            });
        } catch (error) {
            throw asRefusal(error);
        }
        const names = await this.names.subjects(ctx, children);
        return {
            parent,
            children,
            result,
            preview: {
                parentLineId: String(parent.id),
                metric: parent.metric,
                method: req.method,
                amount: parent.amount,
                reserveAmount: result.reserve,
                reserveAllowed,
                remainder: result.remainder,
                historyBasis: basis,
                historyFrom: period?.from ?? null,
                historyTo: period?.to ?? null,
                rows: children.map(child => ({
                    lineId: String(child.id),
                    subjectId: child.subjectId,
                    subjectName: names.get(subjectKey(child.kind, child.subjectId)) ?? null,
                    currentAmount: child.amount,
                    figure: figures.get(String(child.id)) ?? null,
                    proposedAmount: result.amounts.get(String(child.id)) as number,
                })),
            },
        };
    }

    private periodOf(
        req: AllocationRequest,
        planStart: string,
        planEnd: string,
    ): { from: string; to: string } | null {
        if (req.method === 'seasonality') {
            return { from: sameDaysLastYear(planStart), to: sameDaysLastYear(planEnd) };
        }
        if (req.method !== 'history') return null;
        const { historyFrom: from, historyTo: to } = req;
        if (!from || !to || !DAY.test(from) || !DAY.test(to) || from > to) {
            throw new UserInputError('The history period needs valid dates, from not after to');
        }
        return { from, to };
    }

    private async figures(
        ctx: RequestContext,
        req: AllocationRequest,
        view: NonNullable<Awaited<ReturnType<SalesPlanLinesService['visibleLines']>>>,
        parent: SalesPlanLine,
        children: readonly SalesPlanLine[],
        period: { from: string; to: string } | null,
        basis: PlanBasis | null,
        mayReadFact: boolean,
    ): Promise<Map<string, number>> {
        if (period && basis) {
            const below = subtreeOf(view.shown, [req.parentLineId], false);
            const byLine = await this.history.figures(ctx, {
                version: view.version,
                plan: view.plan,
                metric: parent.metric,
                lines: view.shown.filter(
                    line => below.has(line.id as number) && line.metric === parent.metric,
                ),
                childIds: children.map(child => child.id as number),
                basis,
                from: period.from,
                to: period.to,
                mayReadFact,
            });
            return new Map([...byLine].map(([id, fact]) => [String(id), fact]));
        }
        const known = new Set(children.map(child => String(child.id)));
        const figures = new Map<string, number>();
        for (const { lineId, value } of req.figures) {
            if (!known.has(String(lineId))) throw new UserInputError('Unknown child line');
            if (!isMinorUnits(value)) throw new UserInputError('Invalid figure');
            figures.set(String(lineId), value);
        }
        return figures;
    }
}
