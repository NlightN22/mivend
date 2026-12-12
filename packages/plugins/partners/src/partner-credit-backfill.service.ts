import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, lockAggregates } from 'shared';

import { PartnerCreditInitService, type PartnerInitialCredit } from './partner-credit-init.service';
import { unlinkLockKey } from './partner-link.service';
import { PartnerScopeService } from './partner-scope.service';

export const BACKFILL_BATCH = 200;
export const BACKFILL_MAX_BATCHES = 50;
const SAMPLE = 5;

export interface CreditBackfillSample {
    partnerId: number;
    creditLimitAmount: string | null;
    creditTermDays: number | null;
}

export interface CreditBackfillResult {
    dryRun: boolean;
    scanned: number;
    partnersToSet: number;
    leftNull: number;
    changedMeanwhile: number;
    batches: number;
    hasMore: boolean;
    sample: CreditBackfillSample[];
}

const NEXT_IDS = `SELECT id FROM partner
    WHERE status = 'active' AND "retiredIntoPartnerId" IS NULL
      AND "creditLimitAmount" IS NULL AND "creditTermDays" IS NULL AND id > $1
    ORDER BY id LIMIT $2`;

// Bounded, restartable: a call handles at most 50 batches of 200 and reports hasMore; reruns only meet partners still without figures.
@Injectable()
export class PartnerCreditBackfillService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly init: PartnerCreditInitService,
    ) {}

    async run(
        ctx: RequestContext,
        dryRun: boolean,
        batchSize = BACKFILL_BATCH,
    ): Promise<CreditBackfillResult> {
        await this.scopes.assertWholeCompany(ctx);
        const result: CreditBackfillResult = {
            dryRun,
            scanned: 0,
            partnersToSet: 0,
            leftNull: 0,
            changedMeanwhile: 0,
            batches: 0,
            hasMore: false,
            sample: [],
        };
        let cursor = 0;
        while (result.batches < BACKFILL_MAX_BATCHES) {
            const ids = (
                await ctxQuery<Array<{ id: number }>>(this.connection, ctx, NEXT_IDS, [
                    cursor,
                    batchSize,
                ])
            ).map(row => Number(row.id));
            if (ids.length === 0) return result;
            cursor = ids[ids.length - 1];
            result.batches += 1;
            result.scanned += ids.length;
            if (dryRun) this.count(result, await this.init.compute(ctx, ids), null);
            else {
                const done = await this.connection.withTransaction(ctx, tx =>
                    this.writeBatch(tx, ids),
                );
                this.count(result, done.computed, done.written);
            }
            if (ids.length < batchSize) return result;
        }
        result.hasMore = true;
        return result;
    }

    private async writeBatch(
        tx: RequestContext,
        ids: number[],
    ): Promise<{ computed: PartnerInitialCredit[]; written: number[] }> {
        await lockAggregates(this.connection, tx, ids.map(unlinkLockKey));
        const computed = await this.init.compute(tx, ids);
        return { computed, written: await this.init.write(tx, computed) };
    }

    private count(
        result: CreditBackfillResult,
        computed: PartnerInitialCredit[],
        written: number[] | null,
    ): void {
        const setable = computed.filter(f => f.amount !== null || f.termDays !== null);
        result.leftNull += computed.length - setable.length;
        result.partnersToSet += written ? written.length : setable.length;
        if (written) result.changedMeanwhile += setable.length - written.length;
        for (const f of setable) {
            if (result.sample.length >= SAMPLE) break;
            if (written && !written.includes(f.partnerId)) continue;
            result.sample.push({
                partnerId: f.partnerId,
                creditLimitAmount: f.amount,
                creditTermDays: f.termDays,
            });
        }
    }
}
