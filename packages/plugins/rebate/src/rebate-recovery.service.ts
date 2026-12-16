import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery } from 'shared';

import type { RebateBasis } from './rebate-basis';
import type { SalesLine } from './rebate-sales-lines';
import { RebateSettlementLinesService } from './rebate-settlement-lines.service';
import { RebateOverlapShareService } from './overlap/rebate-overlap-share.service';
import { accrualDelta } from './rebate-scale';

export interface PrefetchedReturns {
    originalUuid: string;
    returns: SalesLine[] | null;
}

const WARNED = new Set<string>();

interface Original {
    uuid: string;
    agreementVersion: number;
    periodFrom: string;
    periodTo: string;
    factBase: string;
}

// Withholds a paid rebate on returns of settled goods: a negative settlement linked to the latest confirmed regular one.
// Owner decision: it needs no approval and is created confirmed. Must run under the lock of the agreement or program; one recovery per original and recalculation version.
@Injectable()
export class RebateRecoveryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly lines: RebateSettlementLinesService,
        private readonly overlap?: RebateOverlapShareService,
    ) {}

    // The slow ListSalesLines reads run before the lock; recover() uses them only while the same original is still the latest.
    async prefetch(
        ctx: RequestContext,
        basis: RebateBasis,
        today: string,
    ): Promise<PrefetchedReturns | null> {
        if (basis.assortment) return null;
        const original = await this.latestOriginal(ctx, basis);
        if (!original) return null;
        const returns = await this.lines.returnLines(ctx, basis, original.periodTo, today);
        return { originalUuid: original.uuid, returns };
    }

    private async latestOriginal(
        ctx: RequestContext,
        basis: RebateBasis,
    ): Promise<Original | null> {
        const [original] = await ctxQuery<Original[]>(
            this.connection,
            ctx,
            `SELECT uuid, "agreementVersion", "periodFrom"::text, "periodTo"::text, "factBase"::text
               FROM rebate_settlement WHERE "agreementUuid" = $1 AND kind = 'regular' AND status = 'confirmed'
                AND "periodTo" = (SELECT MAX("periodTo") FROM rebate_settlement WHERE "agreementUuid" = $1 AND kind = 'regular')
              LIMIT 1`,
            [basis.uuid],
        );
        return original ?? null;
    }

    async recover(
        ctx: RequestContext,
        basis: RebateBasis,
        prefetched: PrefetchedReturns | null,
    ): Promise<string | null> {
        if (basis.assortment) return null;
        const original = await this.latestOriginal(ctx, basis);
        if (!original || !prefetched || prefetched.originalUuid !== original.uuid) return null;
        const returns = prefetched.returns;
        if (!returns || returns.length === 0) return null;
        const returned = returns.reduce((sum, l) => sum - l.baseAmount, 0);
        const base = Math.max(0, Number(original.factBase) - returned);
        const accrual = accrualDelta(basis.scale, base, 0, basis.limit);
        const shared = this.overlap
            ? await this.overlap.adjust(
                  ctx,
                  basis,
                  { cumulative: accrual.cumulative, base },
                  original.periodTo,
              )
            : null;
        if (shared === 'unknown') return null;
        const due = {
            ratePercent: accrual.ratePercent,
            cumulative: shared?.cumulative ?? accrual.cumulative,
        };
        const [paid] = await ctxQuery<Array<{ paid: string; version: number }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0)::text AS paid,
                    COALESCE(MAX("recalculationVersion") FILTER (WHERE "correctsSettlementUuid" = $2), 0) AS version
               FROM rebate_settlement WHERE "agreementUuid" = $1`,
            [basis.uuid, original.uuid],
        );
        const amount = due.cumulative - Number(paid.paid);
        if (amount >= 0) return null;
        const recovered = await this.lines.recoveredKeys(ctx, original.uuid);
        const fresh = returns.filter(l => !recovered.has(`${l.documentId}|${l.productErpId}`));
        if (fresh.length === 0) {
            const key = `${original.uuid}:${paid.version}`;
            if (!WARNED.has(key)) {
                WARNED.add(key);
                Logger.warn(
                    `Rebate recovery of settlement ${original.uuid} skipped: ${amount} is owed but no new return lines explain it`,
                    'Rebate',
                );
            }
            return null;
        }
        const number = await this.numbering.next(ctx, 'rebate-settlement');
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo", "factBase", "ratePercent", "settledBefore", amount, "programUuid", kind, "correctsSettlementUuid", "recalculationVersion", status, "reviewedAt")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'recovery', $11, $12, 'confirmed', now())
             ON CONFLICT ("correctsSettlementUuid", "recalculationVersion") WHERE kind = 'recovery' DO NOTHING RETURNING uuid`,
            [
                number,
                basis.uuid,
                original.agreementVersion,
                original.periodFrom,
                original.periodTo,
                fresh.reduce((sum, l) => sum + l.baseAmount, 0),
                due.ratePercent,
                paid.paid,
                amount,
                basis.programUuid,
                original.uuid,
                Number(paid.version) + 1,
            ],
        );
        if (!row) return null;
        await this.lines.store(ctx, row.uuid, fresh, amount);
        Logger.info(
            `Rebate recovery ${number} of settlement ${original.uuid} created automatically, no approval (owner decision)`,
            'Rebate',
        );
        return row.uuid;
    }
}
