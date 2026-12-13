import { Injectable } from '@nestjs/common';
import { EventBus, Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { RebateSettlementCreatedEvent } from './rebate-settlement-created.event';

import { RebateAccrualService, type AccrualOutcome } from './rebate-accrual.service';
import { RebateSettlementService } from './rebate-settlement.service';

const BATCH = 100;

export type AccrualRunResult = Record<AccrualOutcome | 'failed', number>;

// Accrues every active agreement whose period has started; one failing agreement never stops the others and is counted as unknown.
@Injectable()
export class RebateAccrualRunService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accrual: RebateAccrualService,
        private readonly settlements: RebateSettlementService,
        private readonly eventBus: EventBus,
    ) {}

    async run(ctx: RequestContext, today: string): Promise<AccrualRunResult> {
        const result: AccrualRunResult = {
            accrued: 0,
            reversed: 0,
            unchanged: 0,
            unknown: 0,
            skipped: 0,
            failed: 0,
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

    // Settles every period that has ended; a repeat run creates nothing because a period is unique per agreement.
    async settleAll(ctx: RequestContext, today: string): Promise<number> {
        let created = 0;
        let afterId = 0;
        for (;;) {
            const batch = await ctxQuery<Array<{ id: number; uuid: string }>>(
                this.connection,
                ctx,
                `SELECT id, uuid FROM rebate_agreement
                  WHERE status IN ('active', 'suspended', 'ended') AND id > $1 ORDER BY id LIMIT ${BATCH}`,
                [afterId],
            );
            for (const row of batch) {
                created += (await this.settlements.settleDue(ctx, row.uuid, today)).length;
                afterId = row.id;
            }
            if (batch.length < BATCH) {
                await this.republishUnsent(ctx);
                return created;
            }
        }
    }

    // A settlement whose event was lost between the commit and the outbox write is still not_sent an hour later; the builder is idempotent.
    private async republishUnsent(ctx: RequestContext): Promise<void> {
        const rows = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT uuid FROM rebate_settlement WHERE "erpTransferStatus" = 'not_sent' AND "createdAt" < now() - interval '1 hour'
              ORDER BY id LIMIT ${BATCH}`,
        );
        for (const row of rows)
            await this.eventBus.publish(new RebateSettlementCreatedEvent(ctx, row.uuid));
    }

    private async accrue(
        ctx: RequestContext,
        uuid: string,
        today: string,
    ): Promise<AccrualOutcome | 'failed'> {
        try {
            return await this.accrual.accrue(ctx, uuid, today);
        } catch (error) {
            Logger.error(
                `Rebate accrual of agreement ${uuid} failed: ${error instanceof Error ? error.message : String(error)}`,
                'Rebate',
            );
            return 'failed';
        }
    }
}
