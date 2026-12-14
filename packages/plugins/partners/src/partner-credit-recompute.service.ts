import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { creditContractSql } from '@mivend/plugin-counterparty';
import { ctxQuery, lockAggregates } from 'shared';

import { partnerCreditPartnerLockKey } from './credit-change/partner-credit-apply.service';
import { PartnerCreditInitService } from './partner-credit-init.service';
import { lowerOnlyCredit, sameCredit } from './partner-credit-recompute.rule';
import { unlinkLockKey } from './partner-link.service';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerStructureLogService } from './partner-structure-log.service';

export const RECOMPUTE_BATCH = 200;
export const RECOMPUTE_MAX_BATCHES = 50;
const LOCK_TIMEOUT_MS = 10_000;
const CHANGES_CEILING = 200;

export interface CreditRecomputeChange {
    partnerId: number;
    previousCreditLimitAmount: string | null;
    previousCreditTermDays: number | null;
    creditLimitAmount: string | null;
    creditTermDays: number | null;
}

export interface CreditRecomputeResult {
    dryRun: boolean;
    scanned: number;
    changed: number;
    emptied: number;
    keptHigher: number;
    tooManyContracts: number;
    batches: number;
    hasMore: boolean;
    nextAfterPartnerId: number | null;
    changes: CreditRecomputeChange[];
}

export interface CreditRecomputeOptions {
    dryRun: boolean;
    afterPartnerId?: number;
    batchSize?: number;
    maxBatches?: number;
    lockTimeoutMs?: number;
}

// Figures still come from the init: it is logged and no approved credit change is (the only other writer in the code).
const FROM_INIT_SQL = `p.status = 'active' AND p."retiredIntoPartnerId" IS NULL
    AND EXISTS (SELECT 1 FROM partner_structure_log l
        WHERE l.operation = 'credit-init' AND l."partnerIds" @> ARRAY[p.id])
    AND NOT EXISTS (SELECT 1 FROM partner_structure_log l
        WHERE l.operation = 'credit-change' AND l."partnerIds" @> ARRAY[p.id])`;

const HAS_NON_CREDIT_SQL = `EXISTS (SELECT 1 FROM partner_counterparty o
    JOIN contract k ON k."counterpartyId" = o."counterpartyId"::text
    WHERE o."partnerId" = p.id AND o."validTo" IS NULL AND NOT ${creditContractSql('k')})`;

const NEXT_IDS = `SELECT p.id FROM partner p
    WHERE p.id > $1 AND ${FROM_INIT_SQL} AND ${HAS_NON_CREDIT_SQL}
    ORDER BY p.id LIMIT $2`;

const STORED_SQL = `SELECT p.id, p."creditLimitAmount", p."creditTermDays" FROM partner p
    WHERE p.id = ANY($1::int[]) AND ${FROM_INIT_SQL} ORDER BY p.id`;

const UPDATE_SQL = `UPDATE partner SET "creditLimitAmount" = $2::numeric, "creditTermDays" = $3 WHERE id = $1`;

interface StoredRow {
    id: number;
    creditLimitAmount: string | null;
    creditTermDays: number | null;
}

interface Planned {
    scanned: number;
    keptHigher: number;
    tooManyContracts: number;
    changes: CreditRecomputeChange[];
}

// Run by a person once: recomputes init figures of partners holding a non-credit contract; a call handles at most 50 batches.
@Injectable()
export class PartnerCreditRecomputeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly init: PartnerCreditInitService,
        private readonly log: PartnerStructureLogService,
    ) {}

    async run(
        ctx: RequestContext,
        options: CreditRecomputeOptions,
    ): Promise<CreditRecomputeResult> {
        await this.scopes.assertWholeCompany(ctx);
        const { dryRun, batchSize = RECOMPUTE_BATCH, maxBatches = RECOMPUTE_MAX_BATCHES } = options;
        const result: CreditRecomputeResult = {
            dryRun,
            scanned: 0,
            changed: 0,
            emptied: 0,
            keptHigher: 0,
            tooManyContracts: 0,
            batches: 0,
            hasMore: false,
            nextAfterPartnerId: null,
            changes: [],
        };
        let cursor = options.afterPartnerId ?? 0;
        while (result.batches < maxBatches) {
            const ids = (
                await ctxQuery<Array<{ id: number }>>(this.connection, ctx, NEXT_IDS, [
                    cursor,
                    batchSize,
                ])
            ).map(row => Number(row.id));
            if (ids.length === 0) return result;
            cursor = ids[ids.length - 1];
            result.batches += 1;
            const planned = dryRun
                ? await this.plan(ctx, ids, false)
                : await this.connection.withTransaction(ctx, tx =>
                      this.writeBatch(tx, ids, options.lockTimeoutMs ?? LOCK_TIMEOUT_MS),
                  );
            this.count(result, planned);
            if (ids.length < batchSize) return result;
        }
        result.hasMore = true;
        result.nextAfterPartnerId = cursor;
        return result;
    }

    // Membership locks first, then the partner locks an approval takes, then the rows: what is read cannot move.
    private async writeBatch(
        tx: RequestContext,
        ids: number[],
        lockTimeoutMs: number,
    ): Promise<Planned> {
        await ctxQuery(this.connection, tx, "select set_config('lock_timeout', $1, true)", [
            `${lockTimeoutMs}ms`,
        ]);
        await lockAggregates(this.connection, tx, ids.map(unlinkLockKey));
        await lockAggregates(this.connection, tx, ids.map(partnerCreditPartnerLockKey));
        const planned = await this.plan(tx, ids, true);
        for (const change of planned.changes) await this.apply(tx, change);
        return planned;
    }

    private async plan(ctx: RequestContext, ids: number[], lock: boolean): Promise<Planned> {
        const stored = await ctxQuery<StoredRow[]>(
            this.connection,
            ctx,
            lock ? `${STORED_SQL} FOR UPDATE` : STORED_SQL,
            [ids],
        );
        const computed = new Map(
            (
                await this.init.compute(
                    ctx,
                    stored.map(row => Number(row.id)),
                )
            ).map(figures => [figures.partnerId, figures]),
        );
        const planned: Planned = {
            scanned: stored.length,
            keptHigher: 0,
            tooManyContracts: 0,
            changes: [],
        };
        for (const row of stored) {
            const figures = computed.get(Number(row.id));
            if (!figures || figures.overflow) {
                planned.tooManyContracts += 1;
                continue;
            }
            const current = { amount: row.creditLimitAmount, termDays: row.creditTermDays };
            const next = lowerOnlyCredit(current, figures);
            if (next.keptHigher) planned.keptHigher += 1;
            if (sameCredit(current, next)) continue;
            planned.changes.push({
                partnerId: Number(row.id),
                previousCreditLimitAmount: current.amount,
                previousCreditTermDays: current.termDays,
                creditLimitAmount: next.amount,
                creditTermDays: next.termDays,
            });
        }
        return planned;
    }

    // Logged as credit-init, so the figures stay init-derived and the backfill never refills an emptied partner.
    private async apply(tx: RequestContext, change: CreditRecomputeChange): Promise<void> {
        await ctxQuery(this.connection, tx, UPDATE_SQL, [
            change.partnerId,
            change.creditLimitAmount,
            change.creditTermDays,
        ]);
        await this.log.record(tx, {
            operation: 'credit-init',
            reason: `Credit figures recomputed without non-credit contracts: limit ${change.previousCreditLimitAmount ?? 'empty'} -> ${change.creditLimitAmount ?? 'empty'}, term days ${change.previousCreditTermDays ?? 'empty'} -> ${change.creditTermDays ?? 'empty'}`,
            partnerIds: [change.partnerId],
            counterpartyIds: [],
        });
    }

    private count(result: CreditRecomputeResult, planned: Planned): void {
        result.scanned += planned.scanned;
        result.keptHigher += planned.keptHigher;
        result.tooManyContracts += planned.tooManyContracts;
        result.changed += planned.changes.length;
        result.emptied += planned.changes.filter(
            c => c.creditLimitAmount === null && c.creditTermDays === null,
        ).length;
        result.changes.push(...planned.changes.slice(0, CHANGES_CEILING - result.changes.length));
    }
}
