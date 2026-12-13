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

interface SliceRow {
    uuid: string;
    sliceTo: string;
    kind: string;
    amountAccrued: string;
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
                const slices = await ctxQuery<SliceRow[]>(
                    this.connection,
                    txCtx,
                    `SELECT uuid, "sliceTo"::text, kind, "amountAccrued"::text FROM rebate_accrual_slice
                  WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 ORDER BY "sliceTo" DESC, id DESC LIMIT 5000`,
                    [agreement.uuid, agreement.version],
                );
                const accrued = slices.reduce((sum, s) => sum + Number(s.amountAccrued), 0);
                const limit = agreement.limitAmount === null ? null : Number(agreement.limitAmount);
                const result = accrualDelta(agreement.scale, turnover.amount, accrued, limit);
                if (result.delta === 0) return 'unchanged';
                const last = slices[0];
                const kind = result.delta > 0 ? 'accrual' : 'reversal';
                const from = last ? last.sliceTo : agreement.periodFrom;
                const corrects =
                    kind === 'reversal'
                        ? (slices.find(s => s.kind === 'accrual')?.uuid ?? null)
                        : null;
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
