import { Injectable } from '@nestjs/common';
import { EventBus, Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { earnedByPeriodEnd, type EarnedRebate } from './rebate-earned';
import {
    cutAmount,
    cutDemandOfOthers,
    loadRebateBasis,
    partnerLockKey,
    rebateRefLockKey,
    type RebateBasis,
    type RebateRef,
} from './rebate-basis';
import { RebateFactPort } from './rebate-fact-source';
import { assortmentCounts, type AssortmentProgress } from './rebate-assortment';
import { RebateOverlapShareService } from './overlap/rebate-overlap-share.service';
import type { OverlapTrace } from './overlap/rebate-overlap-types';
import { countedSince, judgedPerInterval, measureRebate } from './rebate-measure';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import type { GrowthBaseFigure, GrowthProgress } from './rebate-growth';
import { scopeOwnerOf } from './rebate-turnover-filter';
import { accrualDelta } from './rebate-scale';
import { dueSettlementPeriods } from './rebate-periods';
import { RebateRecoveryService } from './rebate-recovery.service';
import { acceptanceMissing, type AcceptanceGate } from './rebate-acceptance-gate';
import { RebateSettlementConfirmedEvent } from './rebate-settlement-confirmed.event';
import { RebateSettlementLinesService } from './rebate-settlement-lines.service';

// One settlement per agreement (or program participation) and period. Its amount is the accrual on the turnover up to the period end minus what earlier
// settlements paid, not a sum of the slices while the turnover counts (a late slice must not shift it); the unique period key makes a repeat a no-op.
@Injectable()
export class RebateSettlementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly facts: RebateFactPort,
        private readonly lines: RebateSettlementLinesService,
        private readonly recovery: RebateRecoveryService,
        private readonly eventBus: EventBus,
        private readonly overlap?: RebateOverlapShareService,
        private readonly bases?: RebateGrowthBaseService,
    ) {}

    settleDue(ctx: RequestContext, agreementUuid: string, today: string): Promise<string[]> {
        return this.settleRef(ctx, { kind: 'agreement', uuid: agreementUuid }, today);
    }

    settleParticipationDue(
        ctx: RequestContext,
        programUuid: string,
        participationUuid: string,
        today: string,
        gate?: AcceptanceGate,
    ): Promise<string[]> {
        return this.settleRef(
            ctx,
            { kind: 'participation', uuid: participationUuid, programUuid, gate },
            today,
        );
    }

    private async settleRef(ctx: RequestContext, ref: RebateRef, today: string): Promise<string[]> {
        const early = await loadRebateBasis(this.connection, ctx, ref);
        const returns = early ? await this.recovery.prefetch(ctx, early, today) : null;
        if (!early) return [];
        const done = await withAggregateLock(
            this.connection,
            ctx,
            partnerLockKey(early.partnerUuid),
            txCtx => this.settleLocked(txCtx, ref, today, returns),
        );
        if (done.recovered) {
            await this.eventBus.publish(new RebateSettlementConfirmedEvent(ctx, done.recovered));
        }
        return done.created;
    }

    private settleLocked(
        ctx: RequestContext,
        ref: RebateRef,
        today: string,
        returns: Awaited<ReturnType<RebateRecoveryService['prefetch']>>,
    ): Promise<{ created: string[]; recovered: string | null }> {
        return withAggregateLock(this.connection, ctx, rebateRefLockKey(ref), async txCtx => {
            const basis = await loadRebateBasis(this.connection, txCtx, ref);
            const none = { created: [] as string[], recovered: null as string | null };
            if (!basis || !['active', 'suspended', 'ended'].includes(basis.status)) return none;
            // Nothing is settled before the acceptance; the first run after it settles every due period.
            if (await acceptanceMissing(this.connection, txCtx, ref, basis.partnerUuid)) {
                return none;
            }
            if (basis.unsupportedPolicy) {
                Logger.warn(
                    `Rebate settlement of participation ${basis.uuid} skipped: budget policy ${basis.unsupportedPolicy} is not implemented`,
                    'Rebate',
                );
                return none;
            }
            const created: string[] = [];
            for (const period of dueSettlementPeriods(
                basis.periodFrom,
                basis.periodTo,
                basis.settlementInterval,
                today,
            )) {
                const uuid = await this.settle(txCtx, basis, period.from, period.to, today);
                if (uuid) created.push(uuid);
            }
            const recovered = await this.recovery.recover(txCtx, basis, returns);
            if (recovered) created.push(recovered);
            return { created, recovered };
        });
    }

    // The amount due by the period end on the fact counted since `from`. Outside the program scope it is what was accrued.
    private async dueCumulative(
        ctx: RequestContext,
        basis: RebateBasis & { growthBase?: GrowthBaseFigure | null },
        from: string,
        to: string,
        factTo: string,
    ): Promise<
        | (EarnedRebate & {
              assortment?: AssortmentProgress | null;
              growth?: GrowthProgress | null;
              trace?: OverlapTrace | null;
          })
        | null
    > {
        const owner = scopeOwnerOf(basis);
        const fact = await measureRebate(this.facts, ctx, basis, from, factTo, owner);
        if (fact) {
            const accrual = accrualDelta(
                fact.scale,
                fact.amount,
                0,
                basis.limit,
                basis.scaleMethod,
            );
            const shared = this.overlap
                ? await this.overlap.adjust(
                      ctx,
                      basis,
                      { cumulative: accrual.cumulative, base: fact.amount },
                      factTo,
                  )
                : null;
            if (shared === 'unknown') return null;
            return {
                trace: shared?.trace ?? null,
                amount: shared ? shared.cumulative : accrual.cumulative,
                factBase: fact.amount,
                volumeKg: fact.volumeKg,
                unweighedAmount: fact.unweighedAmount,
                ratePercent: accrual.ratePercent,
                assortment: fact.assortment,
                growth: fact.growth,
            };
        }
        const outside =
            basis.programUuid && (await this.facts.isOutsideScope(ctx, owner, basis.partnerUuid));
        return outside ? earnedByPeriodEnd(this.connection, ctx, basis, to, from) : null;
    }

    private async settle(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
        today: string,
    ): Promise<string | null> {
        const [existing] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT uuid FROM rebate_settlement WHERE "agreementUuid" = $1 AND "periodFrom" = $2 AND "periodTo" = $3 AND kind = 'regular' LIMIT 1`,
            [basis.uuid, from, to],
        );
        if (existing) return null;
        const factTo = basis.exitedOn && basis.exitedOn < to ? basis.exitedOn : to;
        // An assortment or a growth interval is judged alone, so nothing paid before it is subtracted.
        const alone = judgedPerInterval(basis);
        const countedFrom = alone ? from : basis.periodFrom;
        if (factTo < countedSince(countedFrom, basis.countedFrom)) return null;
        const growthBase = basis.growth
            ? await this.fixBase(ctx, basis, from, to, today)
            : undefined;
        if (growthBase === null) return null;
        const due = await this.dueCumulative(
            ctx,
            { ...basis, growthBase },
            countedFrom,
            to,
            factTo,
        );
        if (!due) return null;
        const [{ before, counted }] = await ctxQuery<Array<{ before: string; counted: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0)::text AS before, COALESCE(SUM(amount + "adjustmentAmount"), 0)::text AS counted
               FROM rebate_settlement WHERE "agreementUuid" = $1`,
            [basis.uuid],
        );
        // Adjustments stay out of the baseline (they are not undone next period) but count against the limit.
        const room = basis.limit === null ? Infinity : basis.limit - Number(counted);
        const settledBefore = alone ? '0' : before;
        let earned = due.amount;
        if (basis.cutBudget !== null && basis.programUuid) {
            const others = await cutDemandOfOthers(
                this.connection,
                ctx,
                basis.programUuid,
                basis.uuid,
            );
            earned = cutAmount(due.amount, basis.cutBudget, others);
        }
        const amount = Math.min(earned - Number(settledBefore), room);
        if (amount <= 0) return null;
        const sales = await this.lines.saleLinesOfPeriod(ctx, basis, from, factTo, null);
        if (!sales || sales.length === 0) {
            Logger.warn(
                `Rebate settlement of ${basis.uuid} for ${to} waits: no sale lines (${sales ? 'none' : 'unknown'})`,
                'Rebate',
            );
            return null;
        }
        const number = await this.numbering.next(ctx, 'rebate-settlement');
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo", "factBase", "ratePercent", "settledBefore", amount, "programUuid", assortment, "baseFigure", "volumeKg", "unweighedAmount")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
             ON CONFLICT ("agreementUuid", "periodFrom", "periodTo") WHERE kind = 'regular' DO NOTHING RETURNING uuid`,
            [
                number,
                basis.uuid,
                basis.version,
                from,
                to,
                due.factBase,
                due.ratePercent,
                settledBefore,
                amount,
                basis.programUuid,
                assortmentCounts(due.assortment),
                due.growth?.base ? JSON.stringify(due.growth.base) : null,
                due.volumeKg ?? null,
                due.unweighedAmount ?? null,
            ],
        );
        if (!row) return null;
        if (due.trace) {
            await ctxQuery(
                this.connection,
                ctx,
                `UPDATE rebate_settlement SET "overlapTrace" = $2 WHERE uuid = $1`,
                [row.uuid, JSON.stringify(due.trace)],
            );
        }
        await this.lines.store(ctx, row.uuid, sales, amount);
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_accrual_slice SET "settlementUuid" = $1
              WHERE "agreementUuid" = $2 AND "settlementUuid" IS NULL AND "sliceTo" <= $3::date`,
            [row.uuid, basis.uuid, to],
        );
        return row.uuid;
    }

    // Unknown (null) waits: the base is never replaced by a zero. Fixed once per interval, then reused.
    private async fixBase(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
        today: string,
    ): Promise<GrowthBaseFigure | null> {
        const figure = (await this.bases?.fix(ctx, basis, from, to, today)) ?? null;
        if (!figure) {
            Logger.warn(
                `Rebate settlement of ${basis.uuid} for ${to} waits: the growth base is not known`,
                'Rebate',
            );
        }
        return figure;
    }
}
