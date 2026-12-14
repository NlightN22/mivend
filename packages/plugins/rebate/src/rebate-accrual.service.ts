import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { loadRebateBasis, rebateRefLockKey, type RebateRef } from './rebate-basis';
import { RebateFactPort } from './rebate-fact-source';
import { scopeOwnerOf } from './rebate-turnover-filter';
import { accrualDelta } from './rebate-scale';

export type AccrualOutcome = 'accrued' | 'reversed' | 'unchanged' | 'unknown' | 'skipped';

// One slice per run: the whole-turnover accrual is recomputed and only the difference is booked, so a repeat run adds nothing and a return books a linked reversal.
@Injectable()
export class RebateAccrualService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
    ) {}

    accrue(ctx: RequestContext, agreementUuid: string, asOf: string): Promise<AccrualOutcome> {
        return this.book(ctx, { kind: 'agreement', uuid: agreementUuid }, asOf);
    }

    accrueParticipation(
        ctx: RequestContext,
        programUuid: string,
        participationUuid: string,
        asOf: string,
    ): Promise<AccrualOutcome> {
        return this.book(
            ctx,
            { kind: 'participation', uuid: participationUuid, programUuid },
            asOf,
        );
    }

    private book(ctx: RequestContext, ref: RebateRef, asOf: string): Promise<AccrualOutcome> {
        return withAggregateLock(this.connection, ctx, rebateRefLockKey(ref), async txCtx => {
            const basis = await loadRebateBasis(this.connection, txCtx, ref);
            if (!basis || basis.status !== 'active') return 'skipped';
            if (basis.unsupportedPolicy) {
                Logger.warn(
                    `Rebate accrual of participation ${basis.uuid} skipped: budget policy ${basis.unsupportedPolicy} is not implemented`,
                    'Rebate',
                );
                return 'skipped';
            }
            const to = asOf < basis.periodTo ? asOf : basis.periodTo;
            // An exit cuts the turnover, not the slice date: a backdated exit still books its correction.
            const factTo = basis.exitedOn && basis.exitedOn < to ? basis.exitedOn : to;
            if (factTo < basis.periodFrom) return 'skipped';
            const turnover = await this.facts.turnover(
                txCtx,
                basis.partnerUuid,
                basis.currency,
                basis.periodFrom,
                factTo,
                scopeOwnerOf(basis),
            );
            if (!turnover) {
                // Outside the program scope is not participating: nothing new, nothing booked is reversed.
                const outside =
                    basis.programUuid &&
                    (await this.facts.isOutsideScope(
                        txCtx,
                        scopeOwnerOf(basis),
                        basis.partnerUuid,
                    ));
                return outside ? 'skipped' : 'unknown';
            }
            const [totals] = await ctxQuery<Array<{ accrued: string }>>(
                this.connection,
                txCtx,
                `SELECT COALESCE(SUM("amountAccrued"), 0)::text AS accrued FROM rebate_accrual_slice
                  WHERE "agreementUuid" = $1 AND "agreementVersion" = $2`,
                [basis.uuid, basis.version],
            );
            const [last] = await ctxQuery<Array<{ sliceTo: string }>>(
                this.connection,
                txCtx,
                `SELECT "sliceTo"::text FROM rebate_accrual_slice
                  WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
                [basis.uuid, basis.version],
            );
            if (last && last.sliceTo > to) return 'skipped';
            const accrued = Number(totals.accrued);
            const result = accrualDelta(basis.scale, turnover.amount, accrued, basis.limit);
            if (result.delta === 0) return 'unchanged';
            const kind = result.delta > 0 ? 'accrual' : 'reversal';
            const from = last ? last.sliceTo : basis.periodFrom;
            const [origin] =
                kind === 'reversal'
                    ? await ctxQuery<Array<{ uuid: string }>>(
                          this.connection,
                          txCtx,
                          `SELECT uuid FROM rebate_accrual_slice WHERE "agreementUuid" = $1 AND "agreementVersion" = $2
                                AND kind = 'accrual' ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
                          [basis.uuid, basis.version],
                      )
                    : [];
            const corrects = origin?.uuid ?? null;
            const inserted = await ctxQuery<Array<{ uuid: string }>>(
                this.connection,
                txCtx,
                `INSERT INTO rebate_accrual_slice (uuid, "agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind,
                        "correctsSliceUuid", "factBase", "ratePercent", "amountAccrued", "factDataDate", "programUuid")
                 VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                 ON CONFLICT ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind) DO NOTHING
                 RETURNING uuid`,
                [
                    basis.uuid,
                    basis.version,
                    from,
                    to,
                    kind,
                    corrects,
                    turnover.amount,
                    result.ratePercent,
                    result.delta,
                    turnover.dataDate,
                    basis.programUuid,
                ],
            );
            if (inserted.length === 0) return 'unchanged';
            return kind === 'accrual' ? 'accrued' : 'reversed';
        });
    }
}
