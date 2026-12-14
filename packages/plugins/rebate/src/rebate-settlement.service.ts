import { Injectable } from '@nestjs/common';
import { EventBus, Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateSettlementCreatedEvent } from './rebate-settlement-created.event';
import {
    loadRebateBasis,
    rebateRefLockKey,
    type RebateBasis,
    type RebateRef,
} from './rebate-basis';
import { RebateFactPort } from './rebate-fact-source';
import { scopeOwnerOf } from './rebate-turnover-filter';
import { accrualDelta } from './rebate-scale';
import { dueSettlementPeriods } from './rebate-periods';

// One settlement per agreement (or program participation) and period. Its amount is the accrual on the turnover up to the period end minus what earlier
// settlements paid, never a sum of the slices (a slice booked after the period end must not shift it); the unique period key makes a repeat a no-op.
@Injectable()
export class RebateSettlementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly eventBus: EventBus,
        private readonly facts: RebateFactPort,
    ) {}

    settleDue(ctx: RequestContext, agreementUuid: string, today: string): Promise<string[]> {
        return this.settleRef(ctx, { kind: 'agreement', uuid: agreementUuid }, today);
    }

    settleParticipationDue(
        ctx: RequestContext,
        programUuid: string,
        participationUuid: string,
        today: string,
    ): Promise<string[]> {
        return this.settleRef(
            ctx,
            { kind: 'participation', uuid: participationUuid, programUuid },
            today,
        );
    }

    private settleRef(ctx: RequestContext, ref: RebateRef, today: string): Promise<string[]> {
        return withAggregateLock(this.connection, ctx, rebateRefLockKey(ref), async txCtx => {
            const basis = await loadRebateBasis(this.connection, txCtx, ref);
            if (!basis || !['active', 'suspended', 'ended'].includes(basis.status)) return [];
            if (basis.unsupportedPolicy) {
                Logger.warn(
                    `Rebate settlement of participation ${basis.uuid} skipped: budget policy ${basis.unsupportedPolicy} is not implemented`,
                    'Rebate',
                );
                return [];
            }
            const created: string[] = [];
            for (const period of dueSettlementPeriods(
                basis.periodFrom,
                basis.periodTo,
                basis.settlementInterval,
                today,
            )) {
                const uuid = await this.settle(txCtx, basis, period.from, period.to);
                if (uuid) created.push(uuid);
            }
            return created;
        });
    }

    private async settle(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
    ): Promise<string | null> {
        const [existing] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT uuid FROM rebate_settlement WHERE "agreementUuid" = $1 AND "periodFrom" = $2 AND "periodTo" = $3 LIMIT 1`,
            [basis.uuid, from, to],
        );
        if (existing) return null;
        const factTo = basis.exitedOn && basis.exitedOn < to ? basis.exitedOn : to;
        if (factTo < basis.periodFrom) return null;
        const turnover = await this.facts.turnover(
            ctx,
            basis.partnerUuid,
            basis.currency,
            basis.periodFrom,
            factTo,
            scopeOwnerOf(basis),
        );
        if (!turnover) return null;
        const [{ before }] = await ctxQuery<Array<{ before: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0)::text AS before FROM rebate_settlement WHERE "agreementUuid" = $1`,
            [basis.uuid],
        );
        const accrual = accrualDelta(basis.scale, turnover.amount, 0, basis.limit);
        const amount = accrual.cumulative - Number(before);
        if (amount <= 0) return null;
        const number = await this.numbering.next(ctx, 'rebate-settlement');
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo", "factBase", "ratePercent", "settledBefore", amount, "programUuid")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT ("agreementUuid", "periodFrom", "periodTo") DO NOTHING RETURNING uuid`,
            [
                number,
                basis.uuid,
                basis.version,
                from,
                to,
                turnover.amount,
                accrual.ratePercent,
                before,
                amount,
                basis.programUuid,
            ],
        );
        if (!row) return null;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_accrual_slice SET "settlementUuid" = $1
              WHERE "agreementUuid" = $2 AND "settlementUuid" IS NULL AND "sliceTo" <= $3::date`,
            [row.uuid, basis.uuid, to],
        );
        await this.eventBus.publish(new RebateSettlementCreatedEvent(ctx, row.uuid));
        return row.uuid;
    }
}
