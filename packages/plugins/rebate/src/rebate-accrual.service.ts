import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateAgreementStatus } from './entities/rebate-agreement.entity';
import { RebateFactPort } from './rebate-fact-source';
import { accrualDelta, type RebateScaleStep } from './rebate-scale';

export type AccrualOutcome = 'accrued' | 'reversed' | 'unchanged' | 'unknown' | 'skipped';

interface AgreementRow {
    uuid: string;
    version: number;
    partnerUuid: string;
    currency: string;
    status: RebateAgreementStatus;
    periodFrom: string;
    periodTo: string;
    scale: RebateScaleStep[];
    limitAmount: string | null;
}

export const rebateLockKey = (agreementUuid: string): string => `rebate-agreement:${agreementUuid}`;

// One slice per run: the whole-turnover accrual is recomputed and only the difference is booked, so a repeat run adds nothing and a return books a linked reversal.
@Injectable()
export class RebateAccrualService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
    ) {}

    async accrue(
        ctx: RequestContext,
        agreementUuid: string,
        asOf: string,
    ): Promise<AccrualOutcome> {
        return withAggregateLock(
            this.connection,
            ctx,
            rebateLockKey(agreementUuid),
            async txCtx => {
                const [agreement] = await ctxQuery<AgreementRow[]>(
                    this.connection,
                    txCtx,
                    `SELECT uuid, version, "partnerUuid", currency, status, "periodFrom"::text, "periodTo"::text, scale, "limitAmount"::text
                   FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
                    [agreementUuid],
                );
                if (!agreement || agreement.status !== 'active') return 'skipped';
                const to = asOf < agreement.periodTo ? asOf : agreement.periodTo;
                if (to < agreement.periodFrom) return 'skipped';
                const turnover = await this.facts.turnover(
                    txCtx,
                    agreement.partnerUuid,
                    agreement.currency,
                    agreement.periodFrom,
                    to,
                );
                if (!turnover) return 'unknown';
                const [totals] = await ctxQuery<Array<{ accrued: string }>>(
                    this.connection,
                    txCtx,
                    `SELECT COALESCE(SUM("amountAccrued"), 0)::text AS accrued FROM rebate_accrual_slice
                  WHERE "agreementUuid" = $1 AND "agreementVersion" = $2`,
                    [agreement.uuid, agreement.version],
                );
                const [last] = await ctxQuery<Array<{ sliceTo: string }>>(
                    this.connection,
                    txCtx,
                    `SELECT "sliceTo"::text FROM rebate_accrual_slice
                  WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
                    [agreement.uuid, agreement.version],
                );
                if (last && last.sliceTo > to) return 'skipped';
                const accrued = Number(totals.accrued);
                const limit = agreement.limitAmount === null ? null : Number(agreement.limitAmount);
                const result = accrualDelta(agreement.scale, turnover.amount, accrued, limit);
                if (result.delta === 0) return 'unchanged';
                const kind = result.delta > 0 ? 'accrual' : 'reversal';
                const from = last ? last.sliceTo : agreement.periodFrom;
                const [origin] =
                    kind === 'reversal'
                        ? await ctxQuery<Array<{ uuid: string }>>(
                              this.connection,
                              txCtx,
                              `SELECT uuid FROM rebate_accrual_slice WHERE "agreementUuid" = $1 AND "agreementVersion" = $2
                                AND kind = 'accrual' ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
                              [agreement.uuid, agreement.version],
                          )
                        : [];
                const corrects = origin?.uuid ?? null;
                const inserted = await ctxQuery<Array<{ uuid: string }>>(
                    this.connection,
                    txCtx,
                    `INSERT INTO rebate_accrual_slice (uuid, "agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind,
                        "correctsSliceUuid", "factBase", "ratePercent", "amountAccrued", "factDataDate")
                 VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                 ON CONFLICT ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind) DO NOTHING
                 RETURNING uuid`,
                    [
                        agreement.uuid,
                        agreement.version,
                        from,
                        to,
                        kind,
                        corrects,
                        turnover.amount,
                        result.ratePercent,
                        result.delta,
                        turnover.dataDate,
                    ],
                );
                if (inserted.length === 0) return 'unchanged';
                return kind === 'accrual' ? 'accrued' : 'reversed';
            },
        );
    }
}
