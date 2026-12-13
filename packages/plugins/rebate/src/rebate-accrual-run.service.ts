import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { RebateAccrualService, type AccrualOutcome } from './rebate-accrual.service';

const BATCH = 100;

export type AccrualRunResult = Record<AccrualOutcome, number>;

// Accrues every active agreement whose period has started; one failing agreement never stops the others and is counted as unknown.
@Injectable()
export class RebateAccrualRunService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accrual: RebateAccrualService,
    ) {}

    async run(ctx: RequestContext, today: string): Promise<AccrualRunResult> {
        const result: AccrualRunResult = {
            accrued: 0,
            reversed: 0,
            unchanged: 0,
            unknown: 0,
            skipped: 0,
        };
        let afterId = 0;
        for (;;) {
            const batch = await ctxQuery<Array<{ id: number; uuid: string }>>(
                this.connection,
                ctx,
                `SELECT id, uuid FROM rebate_agreement
                  WHERE status = 'active' AND "periodFrom" <= $1::date AND id > $2 ORDER BY id LIMIT ${BATCH}`,
                [today, afterId],
            );
            for (const row of batch) {
                result[await this.accrue(ctx, row.uuid, today)] += 1;
                afterId = row.id;
            }
            if (batch.length < BATCH) return result;
        }
    }

    private async accrue(
        ctx: RequestContext,
        uuid: string,
        today: string,
    ): Promise<AccrualOutcome> {
        try {
            return await this.accrual.accrue(ctx, uuid, today);
        } catch {
            return 'unknown';
        }
    }
}
