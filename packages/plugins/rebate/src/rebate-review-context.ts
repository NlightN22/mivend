import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateSettlement } from './entities/rebate-settlement.entity';
import { loadRebateBasis, partnerLockKey, rebateRefLockKey, type RebateRef } from './rebate-basis';
import { RebateReviewError } from './rebate-review-error';

// Only a calculation that is neither on approval nor confirmed changes, and only as the financier saw it.
export function assertOpen(settlement: RebateSettlement, revision: number): void {
    if (settlement.status === 'confirmed') throw new RebateReviewError('ALREADY_CONFIRMED');
    if (settlement.status === 'approval') throw new RebateReviewError('ON_APPROVAL');
    if (settlement.revision !== revision) throw new RebateReviewError('STALE');
}

export async function saveReviewed(
    connection: TransactionalConnection,
    txCtx: RequestContext,
    settlement: RebateSettlement,
    actorCtx: RequestContext,
): Promise<void> {
    settlement.revision += 1;
    if (actorCtx.activeUserId) settlement.reviewedByUserId = Number(actorCtx.activeUserId);
    settlement.reviewedAt = new Date();
    await connection.getRepository(txCtx, RebateSettlement).save(settlement);
}

// What the earlier and later settlements of the same agreement or participation already hold.
export interface SettledTotals {
    // Calculated amounts without adjustments: the baseline of the next calculation.
    calculated: number;
    // Calculated plus adjustments: what is payable.
    due: number;
    later: boolean;
}

export const refOf = (s: { agreementUuid: string; programUuid: string | null }): RebateRef =>
    s.programUuid
        ? { kind: 'participation', uuid: s.agreementUuid, programUuid: s.programUuid }
        : { kind: 'agreement', uuid: s.agreementUuid };

export async function settledByOthers(
    connection: TransactionalConnection,
    ctx: RequestContext,
    settlement: RebateSettlement,
): Promise<SettledTotals> {
    const [row] = await ctxQuery<Array<{ calculated: string; due: string; later: boolean }>>(
        connection,
        ctx,
        `SELECT COALESCE(SUM(amount), 0)::text AS calculated, COALESCE(SUM(amount + "adjustmentAmount"), 0)::text AS due,
                COALESCE(bool_or("periodTo" > $3::date), false) AS later
           FROM rebate_settlement WHERE "agreementUuid" = $1 AND uuid <> $2`,
        [settlement.agreementUuid, settlement.uuid, settlement.periodTo],
    );
    return { calculated: Number(row.calculated), due: Number(row.due), later: row.later };
}

// Every review action takes the lock the calculation takes, then reads the settlement under it.
export async function withSettlementLock<T>(
    connection: TransactionalConnection,
    ctx: RequestContext,
    uuid: string,
    work: (txCtx: RequestContext, settlement: RebateSettlement) => Promise<T>,
): Promise<T> {
    const found = await connection
        .getRepository(ctx, RebateSettlement)
        .findOne({ where: { uuid } });
    if (!found) throw new RebateReviewError('NOT_FOUND');
    const early = await loadRebateBasis(connection, ctx, refOf(found));
    const locked = (partnerCtx: RequestContext): Promise<T> =>
        withAggregateLock(connection, partnerCtx, rebateRefLockKey(refOf(found)), async txCtx => {
            const settlement = await connection
                .getRepository(txCtx, RebateSettlement)
                .findOne({ where: { uuid } });
            if (!settlement) throw new RebateReviewError('NOT_FOUND');
            return work(txCtx, settlement);
        });
    return early
        ? withAggregateLock(connection, ctx, partnerLockKey(early.partnerUuid), locked)
        : locked(ctx);
}
