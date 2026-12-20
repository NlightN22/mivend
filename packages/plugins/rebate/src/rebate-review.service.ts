import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { RebateSettlementAdjustment } from './entities/rebate-settlement-adjustment.entity';
import type { RebateSettlement } from './entities/rebate-settlement.entity';
import { loadRebateBasis, type RebateBasis } from './rebate-basis';
import { RebateFactPort } from './rebate-fact-source';
import { judgedPerInterval, measureRebate } from './rebate-measure';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import type { GrowthBaseFigure } from './rebate-growth';
import { RebateOverlapShareService } from './overlap/rebate-overlap-share.service';
import { RebateSettlementLinesService } from './rebate-settlement-lines.service';
import {
    assertOpen,
    refOf,
    saveReviewed,
    settledByOthers,
    withSettlementLock,
} from './rebate-review-context';
import { RebateReviewError } from './rebate-review-error';
import { accrualDelta } from './rebate-scale';
import { scopeOwnerOf } from './rebate-turnover-filter';

const TEXT_LIMIT = 500;

// The preparation of a calculation by the financier before it is sent for approval.
@Injectable()
export class RebateReviewService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
        private readonly lines: RebateSettlementLinesService,
        private readonly overlap?: RebateOverlapShareService,
        private readonly bases?: RebateGrowthBaseService,
    ) {}

    adjust(
        ctx: RequestContext,
        uuid: string,
        revision: number,
        amount: number,
        reason: string,
    ): Promise<void> {
        const note = this.text(reason);
        if (!Number.isSafeInteger(amount) || amount === 0) {
            throw new RebateReviewError('AMOUNT_INVALID');
        }
        return withSettlementLock(this.connection, ctx, uuid, async (txCtx, settlement) => {
            assertOpen(settlement, revision);
            if (settlement.kind === 'recovery') throw new RebateReviewError('RECOVERY_FIXED');
            const total = settlement.adjustmentAmount + amount;
            if (settlement.amount + total < 0) throw new RebateReviewError('ADJUSTMENT_NEGATIVE');
            if (amount > 0) await this.assertWithinLimit(txCtx, settlement, total);
            await this.connection.getRepository(txCtx, RebateSettlementAdjustment).save(
                new RebateSettlementAdjustment({
                    settlementUuid: uuid,
                    amount,
                    reason: note,
                    createdByUserId: userId(ctx),
                }),
            );
            settlement.adjustmentAmount = total;
            await saveReviewed(this.connection, txCtx, settlement, ctx);
            await this.lines.reallocate(txCtx, uuid, settlement.amount + total);
        });
    }

    // Recomputes an unconfirmed calculation from current facts. Only the latest one: a later period already counts on this amount.
    recalculate(
        ctx: RequestContext,
        uuid: string,
        revision: number,
        rereadBase = false,
    ): Promise<void> {
        return withSettlementLock(this.connection, ctx, uuid, async (txCtx, settlement) => {
            assertOpen(settlement, revision);
            if (settlement.kind === 'recovery') throw new RebateReviewError('RECOVERY_FIXED');
            const others = await settledByOthers(this.connection, txCtx, settlement);
            if (others.later) throw new RebateReviewError('NOT_LATEST');
            const basis = await loadRebateBasis(this.connection, txCtx, refOf(settlement));
            if (
                !basis ||
                basis.unsupportedPolicy ||
                basis.cutBudget !== null ||
                basis.version !== settlement.agreementVersion ||
                !['active', 'suspended', 'ended'].includes(basis.status)
            ) {
                throw new RebateReviewError('BASIS_UNAVAILABLE');
            }
            const factTo =
                basis.exitedOn && basis.exitedOn < settlement.periodTo
                    ? basis.exitedOn
                    : settlement.periodTo;
            const alone = judgedPerInterval(basis);
            const baseline = alone ? 0 : others.calculated;
            const growthBase = basis.growth
                ? await this.growthBase(txCtx, basis, settlement, rereadBase)
                : undefined;
            if (growthBase === null) throw new RebateReviewError('FACT_UNKNOWN');
            const turnover = await measureRebate(
                this.facts,
                txCtx,
                { ...basis, growthBase },
                alone ? settlement.periodFrom : basis.periodFrom,
                factTo,
                scopeOwnerOf(basis),
            );
            if (!turnover) throw new RebateReviewError('FACT_UNKNOWN');
            const accrual = accrualDelta(
                turnover.scale,
                turnover.amount,
                0,
                basis.limit,
                basis.scaleMethod,
            );
            const shared = this.overlap
                ? await this.overlap.adjust(
                      txCtx,
                      basis,
                      { cumulative: accrual.cumulative, base: turnover.amount },
                      factTo,
                  )
                : null;
            if (shared === 'unknown') throw new RebateReviewError('FACT_UNKNOWN');
            const room = basis.limit === null ? Infinity : basis.limit - others.due;
            const cumulative = shared ? shared.cumulative : accrual.cumulative;
            const amount = Math.max(0, Math.min(cumulative - baseline, room));
            if (amount + settlement.adjustmentAmount < 0) {
                throw new RebateReviewError('ADJUSTMENT_NEGATIVE');
            }
            const sales = await this.lines.saleLinesOfPeriod(
                txCtx,
                basis,
                settlement.periodFrom,
                factTo,
                settlement.uuid,
            );
            if (!sales || (sales.length === 0 && amount + settlement.adjustmentAmount > 0))
                throw new RebateReviewError('FACT_UNKNOWN');
            Object.assign(settlement, {
                factBase: turnover.amount,
                volumeKg: turnover.volumeKg,
                unweighedAmount: turnover.unweighedAmount,
                ratePercent: String(accrual.ratePercent),
                settledBefore: baseline,
                amount,
                status: 'created',
                reviewNote: null,
                overlapTrace: shared?.trace ?? null,
                baseFigure: growthBase ?? null,
            });
            await saveReviewed(this.connection, txCtx, settlement, ctx);
            await this.lines.removeAll(txCtx, settlement.uuid);
            if (sales.length > 0)
                await this.lines.store(
                    txCtx,
                    settlement.uuid,
                    sales,
                    amount + settlement.adjustmentAmount,
                );
        });
    }

    // The fixed base is reused; only an explicit request reads it again. Null is unknown.
    private async growthBase(
        ctx: RequestContext,
        basis: RebateBasis,
        settlement: RebateSettlement,
        reread: boolean,
    ): Promise<GrowthBaseFigure | null> {
        const { periodFrom, periodTo } = settlement;
        const figure = reread
            ? await this.bases?.reread(ctx, basis, periodFrom, periodTo)
            : await this.bases?.stored(ctx, basis.uuid, periodFrom, periodTo);
        return figure ?? null;
    }

    private async assertWithinLimit(
        ctx: RequestContext,
        settlement: RebateSettlement,
        adjustment: number,
    ): Promise<void> {
        const basis = await loadRebateBasis(this.connection, ctx, refOf(settlement));
        if (!basis) throw new RebateReviewError('BASIS_UNAVAILABLE');
        if (basis.limit === null) return;
        const others = await settledByOthers(this.connection, ctx, settlement);
        if (others.due + settlement.amount + adjustment > basis.limit) {
            throw new RebateReviewError('ADJUSTMENT_OVER_LIMIT');
        }
    }

    private text(value: string): string {
        const trimmed = value.trim().slice(0, TEXT_LIMIT);
        if (!trimmed) throw new RebateReviewError('COMMENT_REQUIRED');
        return trimmed;
    }
}

function userId(ctx: RequestContext): number | null {
    return ctx.activeUserId ? Number(ctx.activeUserId) : null;
}
