import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery } from 'shared';

import { assortmentCounts, type AssortmentProgress } from './rebate-assortment';
import { assortmentWithoutReturns } from './rebate-assortment-recovery';
import { growthDue } from './rebate-growth-recovery';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import { judgedPerInterval } from './rebate-measure';
import type { RebateBasis } from './rebate-basis';
import { RebateFactPort } from './rebate-fact-source';
import type { SalesLine } from './rebate-sales-lines';
import { RebateSettlementLinesService } from './rebate-settlement-lines.service';
import { RebateOverlapShareService } from './overlap/rebate-overlap-share.service';
import { accrualDelta, type Accrual } from './rebate-scale';
import { fulfilmentProgress, fulfilmentScale } from './rebate-fulfilment';
import { judgedByWeight, kilogramsOf, volumeScale } from './rebate-volume';

export interface PrefetchedReturns {
    originalUuid: string;
    returns: SalesLine[] | null;
    // Assortment only: the item counts of the settled period without the returned goods.
    assortment: AssortmentProgress | null;
}

const WARNED = new Set<string>();

interface Original {
    uuid: string;
    agreementVersion: number;
    periodFrom: string;
    periodTo: string;
    factBase: string;
    volumeKg: number | null;
}

// Withholds a paid rebate on returns of settled goods: a negative settlement linked to the latest confirmed regular one.
// Owner decision: it needs no approval and is created confirmed. Must run under the lock of the agreement or program; one recovery per original and recalculation version.
@Injectable()
export class RebateRecoveryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly lines: RebateSettlementLinesService,
        private readonly facts: RebateFactPort,
        private readonly overlap?: RebateOverlapShareService,
        private readonly bases?: RebateGrowthBaseService,
    ) {}

    // The slow ListSalesLines reads run before the lock; recover() uses them only while the same original is still the latest.
    async prefetch(
        ctx: RequestContext,
        basis: RebateBasis,
        today: string,
    ): Promise<PrefetchedReturns | null> {
        const original = await this.latestOriginal(ctx, basis);
        if (!original) return null;
        const returns = await this.lines.returnLines(
            ctx,
            basis,
            original.periodTo,
            today,
            judgedPerInterval(basis) ? original.periodFrom : undefined,
        );
        const assortment =
            basis.assortment && returns?.length
                ? await assortmentWithoutReturns(
                      this.facts,
                      this.lines,
                      ctx,
                      basis,
                      { from: original.periodFrom, to: original.periodTo },
                      returns,
                  )
                : null;
        return {
            originalUuid: original.uuid,
            returns: basis.assortment && !assortment ? null : returns,
            assortment,
        };
    }

    private async latestOriginal(
        ctx: RequestContext,
        basis: RebateBasis,
    ): Promise<Original | null> {
        const [original] = await ctxQuery<Original[]>(
            this.connection,
            ctx,
            `SELECT uuid, "agreementVersion", "periodFrom"::text, "periodTo"::text, "factBase"::text, "volumeKg"::float8 AS "volumeKg"
               FROM rebate_settlement WHERE "agreementUuid" = $1 AND kind = 'regular' AND status = 'confirmed'
                AND "periodTo" = (SELECT MAX("periodTo") FROM rebate_settlement WHERE "agreementUuid" = $1 AND kind = 'regular')
              LIMIT 1`,
            [basis.uuid],
        );
        return original ?? null;
    }

    // What the settled period is worth after the returns, what was paid for it so far and the latest recovery version.
    private async owed(
        ctx: RequestContext,
        basis: RebateBasis,
        original: Original,
        prefetched: PrefetchedReturns,
        returns: SalesLine[],
    ): Promise<{
        due: Accrual;
        paid: { paid: string; version: number };
        assortment: AssortmentProgress | null;
    } | null> {
        const returned = returns.reduce((sum, l) => sum - l.baseAmount, 0);
        const base = Math.max(0, Number(original.factBase) - returned);
        const assortment = basis.assortment ? prefetched.assortment : null;
        if (basis.assortment && !assortment) return null;
        // An assortment or growth period stands alone: its payment is its own settlement and recoveries, and the limit leaves out the other periods.
        const byVolume = judgedByWeight(basis);
        if (byVolume && original.volumeKg === null) return null;
        const volumeKg = byVolume
            ? Math.max(0, (original.volumeKg as number) + kilogramsOf(returns))
            : null;
        const [paid] = await ctxQuery<Array<{ paid: string; version: number; others: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount) FILTER (WHERE NOT $3::boolean OR uuid = $2 OR "correctsSettlementUuid" = $2), 0)::text AS paid,
                    COALESCE(MAX("recalculationVersion") FILTER (WHERE "correctsSettlementUuid" = $2), 0) AS version,
                    COALESCE(SUM(amount + "adjustmentAmount") FILTER (WHERE uuid <> $2 AND "correctsSettlementUuid" IS DISTINCT FROM $2), 0)::text AS others
               FROM rebate_settlement WHERE "agreementUuid" = $1`,
            [basis.uuid, original.uuid, judgedPerInterval(basis)],
        );
        let accrual: Accrual;
        if (!judgedPerInterval(basis)) {
            const scale = this.scaleLeft(basis, base, volumeKg);
            accrual = accrualDelta(scale, base, 0, basis.limit, basis.scaleMethod);
        } else {
            const raw = basis.growth
                ? await this.growthAccrual(ctx, basis, original, base)
                : accrualDelta(
                      assortment?.met ? basis.scale : [],
                      base,
                      0,
                      null,
                      basis.scaleMethod,
                  );
            if (!raw) return null;
            const room =
                basis.limit === null ? Infinity : Math.max(0, basis.limit - Number(paid.others));
            accrual = { ...raw, cumulative: Math.min(raw.cumulative, room) };
        }
        // The paid amount went through the overlap policy, so the due one does too, for every metric.
        const shared = this.overlap
            ? await this.overlap.adjust(
                  ctx,
                  basis,
                  { cumulative: accrual.cumulative, base },
                  original.periodTo,
              )
            : null;
        if (shared === 'unknown') return null;
        const due = { ...accrual, cumulative: shared?.cumulative ?? accrual.cumulative };
        return { due, paid, assortment };
    }

    // The scale that still pays on what is left after the returns.
    private scaleLeft(
        basis: RebateBasis,
        base: number,
        volumeKg: number | null,
    ): RebateBasis['scale'] {
        const terms = basis.commitmentTerms;
        if (terms) {
            const done = fulfilmentProgress(terms, volumeKg ?? base);
            return fulfilmentScale(basis.scale, done.met);
        }
        return volumeKg === null ? basis.scale : volumeScale(basis.scale, volumeKg);
    }

    // The fixed base of the settled interval is read, never recomputed; without a usable one nothing is created and the log says why.
    private async growthAccrual(
        ctx: RequestContext,
        basis: RebateBasis,
        original: Original,
        base: number,
    ): Promise<Accrual | null> {
        const figure = await this.bases?.stored(
            ctx,
            basis.uuid,
            original.periodFrom,
            original.periodTo,
        );
        const due = figure ? growthDue(basis.scale, figure, base) : null;
        if (!due) {
            const key = `growth-base:${original.uuid}`;
            if (!WARNED.has(key)) {
                WARNED.add(key);
                Logger.error(
                    `Rebate recovery of growth settlement ${original.uuid} cannot be computed: no usable fixed base (GROWTH_BASE_UNKNOWN)`,
                    'Rebate',
                );
            }
        }
        return due;
    }

    async recover(
        ctx: RequestContext,
        basis: RebateBasis,
        prefetched: PrefetchedReturns | null,
    ): Promise<string | null> {
        const original = await this.latestOriginal(ctx, basis);
        if (!original || !prefetched || prefetched.originalUuid !== original.uuid) return null;
        const returns = prefetched.returns;
        if (!returns || returns.length === 0) return null;
        const owed = await this.owed(ctx, basis, original, prefetched, returns);
        if (!owed) return null;
        const { due, paid, assortment } = owed;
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
            `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo", "factBase", "ratePercent", "settledBefore", amount, "programUuid", kind, "correctsSettlementUuid", "recalculationVersion", status, "reviewedAt", assortment, "volumeKg")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'recovery', $11, $12, 'confirmed', now(), $13, $14)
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
                assortmentCounts(assortment),
                judgedByWeight(basis) ? kilogramsOf(fresh) : null,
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
