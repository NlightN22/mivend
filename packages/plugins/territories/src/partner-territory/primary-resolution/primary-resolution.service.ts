import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { SalesClientTotalsService } from '@mivend/plugin-analytics';
import { ctxQueryBounded } from 'shared';
import { randomUUID } from 'node:crypto';

import { EffectiveDateService } from '../../effective-date.service';
import { APPLY_BATCH, applyBatch, finishWithIndex } from './primary-resolution-apply';
import {
    countOpenPrimaries,
    DEFAULT_SEGMENT_NAMES,
    loadCases,
    type OpenPrimaryCounts,
    type SegmentNames,
} from './primary-resolution-read';
import {
    decide,
    needsTurnover,
    reportRow,
    reportToken,
    type ReportRow,
    type Rule,
    type TurnoverBook,
} from './primary-resolution-rules';
import { loadTurnoverBook, turnoverWindow } from './primary-resolution-turnover';

export interface ResolutionOptions {
    dryRun: boolean;
    // The token a dry run returned; a real run refuses when the data no longer gives the same report.
    confirmationToken?: string | null;
    allowDegraded?: boolean;
    segments?: SegmentNames;
    actorAdministratorId?: string | null;
}

export interface ResolutionAssumptions {
    b2bChannelName: string;
    b2cChannelName: string;
    turnoverFrom: string;
    turnoverTo: string;
}

export interface ResolutionResult {
    dryRun: boolean;
    runDate: string;
    assumptions: ResolutionAssumptions;
    runId: string | null;
    confirmationToken: string;
    before: OpenPrimaryCounts;
    after: OpenPrimaryCounts;
    totalsByRule: Array<{ rule: Rule; partners: number }>;
    resolved: number;
    unresolved: number;
    refused: number;
    degraded: number;
    applied: number;
    changedSinceReport: number;
    indexCreated: boolean;
    rows: ReportRow[];
}

// Data step of #555 (docs/decisions/ADR-003): one open primary territory per partner, then the unique index.
@Injectable()
export class PartnerPrimaryTerritoryResolutionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly dates: EffectiveDateService,
        private readonly sales: SalesClientTotalsService,
    ) {}

    async actorAdministratorId(ctx: RequestContext): Promise<string | null> {
        if (!ctx.activeUserId) return null;
        const [row] = await ctxQueryBounded<{ id: string }>(
            this.connection,
            ctx,
            `SELECT "id"::text AS "id" FROM "administrator" WHERE "userId" = $1`,
            [ctx.activeUserId],
            1,
        );
        return row?.id ?? null;
    }

    async report(
        ctx: RequestContext,
        segments: SegmentNames = DEFAULT_SEGMENT_NAMES,
    ): Promise<{ runDate: string; rows: ReportRow[] }> {
        const runDate = this.dates.today();
        const cases = await loadCases(this.connection, ctx, runDate, segments);
        const erpIds = cases
            .filter(c => needsTurnover(c, runDate))
            .flatMap(c =>
                c.counterparties.filter(cp => cp.managerAdminId !== null).map(cp => cp.erpId),
            );
        const book: TurnoverBook | null =
            erpIds.length === 0
                ? new Map()
                : await loadTurnoverBook(this.sales, ctx, erpIds, runDate);
        const rows = cases.map(c => reportRow(c, decide(c, book, runDate)));
        return { runDate, rows };
    }

    async run(ctx: RequestContext, options: ResolutionOptions): Promise<ResolutionResult> {
        const { runDate, rows } = await this.report(ctx, options.segments);
        const before = await countOpenPrimaries(this.connection, ctx);
        const token = reportToken(rows);
        const window = turnoverWindow(runDate);
        const assumptions: ResolutionAssumptions = {
            b2bChannelName: (options.segments ?? DEFAULT_SEGMENT_NAMES).b2b,
            b2cChannelName: (options.segments ?? DEFAULT_SEGMENT_NAMES).b2c,
            turnoverFrom: window.from.toISOString().slice(0, 10),
            turnoverTo: window.to.toISOString().slice(0, 10),
        };
        const base = { ...summarize(rows), assumptions };
        if (options.dryRun) {
            return {
                ...base,
                dryRun: true,
                runDate,
                runId: null,
                confirmationToken: token,
                before,
                after: before,
                applied: 0,
                changedSinceReport: 0,
                indexCreated: false,
                rows,
            };
        }
        if (options.confirmationToken !== token) {
            throw new UserInputError(
                'The data differs from the dry-run report: run a dry run again and confirm its token',
            );
        }
        if (base.degraded > 0 && !options.allowDegraded) {
            throw new UserInputError(
                `${base.degraded} partners were decided without turnover (analytics unavailable); retry later or pass allowDegraded`,
            );
        }
        const runId = randomUUID();
        const run = { runId, runDate, actorAdministratorId: options.actorAdministratorId ?? null };
        const todo = rows.filter(r => r.status === 'resolved');
        let applied = 0;
        let changed = 0;
        for (let start = 0; start < todo.length; start += APPLY_BATCH) {
            const result = await applyBatch(
                this.connection,
                ctx,
                todo.slice(start, start + APPLY_BATCH),
                run,
            );
            applied += result.applied;
            changed += result.changed.length;
        }
        const index = await finishWithIndex(this.connection, ctx);
        return {
            ...base,
            dryRun: false,
            runDate,
            runId,
            confirmationToken: token,
            before,
            after: await countOpenPrimaries(this.connection, ctx),
            applied,
            changedSinceReport: changed,
            indexCreated: index.created,
            rows,
        };
    }
}

function summarize(
    rows: readonly ReportRow[],
): Pick<ResolutionResult, 'totalsByRule' | 'resolved' | 'unresolved' | 'refused' | 'degraded'> {
    const rules: Rule[] = [1, 2, 3, 4];
    return {
        totalsByRule: rules.map(rule => ({
            rule,
            partners: rows.filter(r => r.rule === rule).length,
        })),
        resolved: rows.filter(r => r.status === 'resolved').length,
        unresolved: rows.filter(r => r.status === 'unresolved').length,
        refused: rows.filter(r => r.status !== 'resolved' && r.status !== 'unresolved').length,
        degraded: rows.filter(r => r.degraded).length,
    };
}
