import { Injectable } from '@nestjs/common';
import { EventBus, RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateSettlementCreatedEvent } from './rebate-settlement-created.event';
import { RebateAccrualService, rebateLockKey } from './rebate-accrual.service';
import { dueSettlementPeriods, type SettlementInterval } from './rebate-periods';

interface AgreementRow {
    uuid: string;
    version: number;
    status: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: SettlementInterval;
}

interface SliceRow {
    uuid: string;
    amountAccrued: string;
    factBase: string;
    ratePercent: string;
}

// One settlement per agreement and period: the accrued slices not settled yet up to the period end; the unique period key makes a repeat run a no-op.
@Injectable()
export class RebateSettlementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly eventBus: EventBus,
        private readonly accrual: RebateAccrualService,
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
                    `SELECT uuid, version, status, "periodFrom"::text, "periodTo"::text, "settlementInterval"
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
        // The last days up to the period end are accrued first; an unknown fact settles nothing, never zero.
        if ((await this.accrual.accrue(ctx, agreement.uuid, to)) === 'unknown') return null;
        const slices = await ctxQuery<SliceRow[]>(
            this.connection,
            ctx,
            `SELECT uuid, "amountAccrued"::text, "factBase"::text, "ratePercent"::text FROM rebate_accrual_slice
              WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 AND "settlementUuid" IS NULL AND "sliceTo" <= $3::date
              ORDER BY "sliceTo", id LIMIT 5000`,
            [agreement.uuid, agreement.version, to],
        );
        const amount = slices.reduce((sum, s) => sum + Number(s.amountAccrued), 0);
        if (slices.length === 0 || amount <= 0) return null;
        const [{ before }] = await ctxQuery<Array<{ before: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0)::text AS before FROM rebate_settlement WHERE "agreementUuid" = $1`,
            [agreement.uuid],
        );
        const last = slices[slices.length - 1];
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
                last.factBase,
                last.ratePercent,
                before,
                amount,
            ],
        );
        if (!row) return null;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_accrual_slice SET "settlementUuid" = $1 WHERE uuid = ANY($2::uuid[])`,
            [row.uuid, slices.map(s => s.uuid)],
        );
        await this.eventBus.publish(new RebateSettlementCreatedEvent(ctx, row.uuid));
        return row.uuid;
    }
}
