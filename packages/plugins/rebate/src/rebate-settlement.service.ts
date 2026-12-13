import { Injectable } from '@nestjs/common';
import { EventBus, RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateSettlementCreatedEvent } from './rebate-settlement-created.event';
import { rebateLockKey } from './rebate-accrual.service';
import { RebateFactPort } from './rebate-fact-source';
import { accrualDelta, type RebateScaleStep } from './rebate-scale';
import { dueSettlementPeriods, type SettlementInterval } from './rebate-periods';

interface AgreementRow {
    uuid: string;
    version: number;
    status: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: SettlementInterval;
    partnerUuid: string;
    currency: string;
    scale: RebateScaleStep[];
    limitAmount: string | null;
}

// One settlement per agreement and period. Its amount is the accrual on the turnover up to the period end minus what earlier
// settlements paid, never a sum of the slices (a slice booked after the period end must not shift it); the unique period key makes a repeat a no-op.
@Injectable()
export class RebateSettlementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly eventBus: EventBus,
        private readonly facts: RebateFactPort,
    ) {}

    async settleDue(ctx: RequestContext, agreementUuid: string, today: string): Promise<string[]> {
        return withAggregateLock(
            this.connection,
            ctx,
            rebateLockKey(agreementUuid),
            async txCtx => {
                const [agreement] = await ctxQuery<AgreementRow[]>(
                    this.connection,
                    txCtx,
                    `SELECT uuid, version, status, "periodFrom"::text, "periodTo"::text, "settlementInterval", "partnerUuid", currency, scale,
                          "limitAmount"::text
                   FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
                    [agreementUuid],
                );
                if (!agreement || !['active', 'suspended', 'ended'].includes(agreement.status))
                    return [];
                const created: string[] = [];
                for (const period of dueSettlementPeriods(
                    agreement.periodFrom,
                    agreement.periodTo,
                    agreement.settlementInterval,
                    today,
                )) {
                    const uuid = await this.settle(txCtx, agreement, period.from, period.to);
                    if (uuid) created.push(uuid);
                }
                return created;
            },
        );
    }

    private async settle(
        ctx: RequestContext,
        agreement: AgreementRow,
        from: string,
        to: string,
    ): Promise<string | null> {
        const [existing] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT uuid FROM rebate_settlement WHERE "agreementUuid" = $1 AND "periodFrom" = $2 AND "periodTo" = $3 LIMIT 1`,
            [agreement.uuid, from, to],
        );
        if (existing) return null;
        const turnover = await this.facts.turnover(
            ctx,
            agreement.partnerUuid,
            agreement.currency,
            agreement.periodFrom,
            to,
        );
        if (!turnover) return null;
        const [{ before }] = await ctxQuery<Array<{ before: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0)::text AS before FROM rebate_settlement WHERE "agreementUuid" = $1`,
            [agreement.uuid],
        );
        const limit = agreement.limitAmount === null ? null : Number(agreement.limitAmount);
        const accrual = accrualDelta(agreement.scale, turnover.amount, 0, limit);
        const amount = accrual.cumulative - Number(before);
        if (amount <= 0) return null;
        const number = await this.numbering.next(ctx, 'rebate-settlement');
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo", "factBase", "ratePercent", "settledBefore", amount)
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
             ON CONFLICT ("agreementUuid", "periodFrom", "periodTo") DO NOTHING RETURNING uuid`,
            [
                number,
                agreement.uuid,
                agreement.version,
                from,
                to,
                turnover.amount,
                accrual.ratePercent,
                before,
                amount,
            ],
        );
        if (!row) return null;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_accrual_slice SET "settlementUuid" = $1
              WHERE "agreementUuid" = $2 AND "settlementUuid" IS NULL AND "sliceTo" <= $3::date`,
            [row.uuid, agreement.uuid, to],
        );
        await this.eventBus.publish(new RebateSettlementCreatedEvent(ctx, row.uuid));
        return row.uuid;
    }
}
