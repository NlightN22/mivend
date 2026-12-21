import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, ctxQuery } from 'shared';

import { clientPartnerUuid } from './rebate-client-partner';
import {
    amountAtGoal,
    amountIfEnded,
    type RebateScaleStep,
    type ScaleMethod,
} from './rebate-scale';
import type { AssortmentProgress, AssortmentTerms } from './rebate-assortment';
import type { CommitmentTerms, FulfilmentProgress } from './rebate-fulfilment';
import { RebateFactPort } from './rebate-fact-source';
import { agreementGoalSql } from './rebate-goal';
import { forecastOf } from './rebate-forecast';
import { currentWindow, judgedPerInterval, measureRebate } from './rebate-measure';
import { measuredProgress } from './rebate-volume';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import type { GrowthProgress, GrowthTerms } from './rebate-growth';

const PUBLISHED = `a."publishedToClient" = true AND a.status IN ('active', 'suspended', 'ended')`;

export interface ClientRebateProgress {
    ratePercent: number;
    currentStep: number | null;
    nextStep: number | null;
    nextThreshold: number | null;
    volumeKg: number | null;
    unweighedAmount: number | null;
    nextRatePercent: number | null;
    factAmount: number;
    missingToNext: number | null;
    goalPercent: number | null;
    amountIfEndedNow: number;
    amountAtGoal: number | null;
    forecastTurnover: number | null;
    forecastBonusAmount: number | null;
    dataDate: Date;
    assortment: AssortmentProgress | null;
    growth: ClientGrowthProgress | null;
    commitment: FulfilmentProgress | null;
}

// The fixed base only, with where it came from; never a figure before it is fixed and never the read data date or cost.
export interface ClientGrowthProgress {
    state: string;
    base: {
        base: number;
        effective: number;
        baseFrom: string;
        baseTo: string;
        basePeriod: string;
    } | null;
    growthPercent: number | null;
}

export const clientGrowth = (growth: GrowthProgress | null): ClientGrowthProgress | null =>
    growth && {
        state: growth.state,
        growthPercent: growth.growthPercent,
        base: growth.base && {
            base: growth.base.base,
            effective: growth.base.effective,
            baseFrom: growth.base.baseFrom,
            baseTo: growth.base.baseTo,
            basePeriod: growth.base.basePeriod,
        },
    };

// What a signed-in customer may see: published terms and progress of its own partner, never another partner's data.
// The owner decided on 2026-12-14 to show the turnover, the goal percent and the distance to the next step; see docs/rebate.md.
@Injectable()
export class RebateClientReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
        private readonly bases?: RebateGrowthBaseService,
    ) {}

    async agreements(ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        const partner = await clientPartnerUuid(this.connection, ctx);
        if (!partner) return [];
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT a.uuid, a.number, a.status, a.currency, a."periodFrom"::text, a."periodTo"::text, a."settlementInterval", a.metric,
                    a.assortment, a.growth, a."commitmentTerms", a.scale, a."scaleMethod", a."limitAmount"::float8 AS "limitAmount", ${agreementGoalSql('a')}::float8 AS "goalAmount"
               FROM rebate_agreement a WHERE a."partnerUuid" = $1 AND ${PUBLISHED} ORDER BY a.id DESC LIMIT 100`,
            [partner],
        );
    }

    private async ownAgreement(
        ctx: RequestContext,
        agreementUuid: string,
    ): Promise<{
        partnerUuid: string;
        metric: string;
        currency: string;
        periodFrom: string;
        periodTo: string;
        scale: RebateScaleStep[];
        scaleMethod: ScaleMethod;
        assortment: AssortmentTerms | null;
        growth: GrowthTerms | null;
        commitmentTerms: CommitmentTerms | null;
        settlementInterval: string;
        goalAmount: string | null;
        limitAmount: string | null;
    } | null> {
        const partner = await clientPartnerUuid(this.connection, ctx);
        if (!partner) return null;
        const [row] = await ctxQuery<
            Array<{
                partnerUuid: string;
                metric: string;
                currency: string;
                periodFrom: string;
                periodTo: string;
                scale: RebateScaleStep[];
                scaleMethod: ScaleMethod;
                assortment: AssortmentTerms | null;
                growth: GrowthTerms | null;
                commitmentTerms: CommitmentTerms | null;
                settlementInterval: string;
                goalAmount: string | null;
                limitAmount: string | null;
            }>
        >(
            this.connection,
            ctx,
            `SELECT a."partnerUuid", a.metric, a.currency, a."periodFrom"::text, a."periodTo"::text, a.scale, a."scaleMethod", a.assortment, a.growth, a."commitmentTerms", a."settlementInterval", ${agreementGoalSql('a')}::text AS "goalAmount",
                    a."limitAmount"::text AS "limitAmount"
               FROM rebate_agreement a WHERE a.uuid = $1 AND a."partnerUuid" = $2 AND ${PUBLISHED} LIMIT 1`,
            [agreementUuid, partner],
        );
        return row ?? null;
    }

    async progress(
        ctx: RequestContext,
        agreementUuid: string,
    ): Promise<ClientRebateProgress | null> {
        const agreement = await this.ownAgreement(ctx, agreementUuid);
        if (!agreement) return null;
        const today = new Date().toISOString().slice(0, 10);
        const to = today < agreement.periodTo ? today : agreement.periodTo;
        if (to < agreement.periodFrom) return null;
        const window = currentWindow(agreement, to);
        const growthBase = agreement.growth
            ? ((await this.bases?.stored(ctx, agreementUuid, window.from, window.to)) ?? null)
            : undefined;
        const turnover = await measureRebate(
            this.facts,
            ctx,
            { ...agreement, growthBase },
            window.from,
            window.to,
            { kind: 'agreement', uuid: agreementUuid },
        );
        if (!turnover) return null;
        const goal = agreement.goalAmount === null ? null : Number(agreement.goalAmount);
        const limit = agreement.limitAmount === null ? null : Number(agreement.limitAmount);
        const [settled] = await ctxQuery<Array<{ total: string }>>(
            this.connection,
            ctx,
            `SELECT COALESCE(SUM(amount), 0)::text AS total FROM rebate_settlement WHERE "agreementUuid" = $1`,
            [agreementUuid],
        );
        const p = measuredProgress(turnover, agreement.scale, goal);
        const byVolume = turnover.volumeKg !== null;
        // Settlements of earlier assortment or growth intervals paid for other turnover; they only use up the limit.
        const paid = Number(settled.total);
        const alone = judgedPerInterval(agreement);
        const room = limit === null || !alone ? limit : Math.max(limit - paid, 0);
        // Neither a scale in kilograms nor a commitment condition has a money forecast.
        const unforecast = byVolume || !!turnover.commitment;
        const forecast =
            alone || unforecast
                ? null
                : forecastOf(
                      turnover.scale,
                      turnover.amount,
                      { from: agreement.periodFrom, to: agreement.periodTo },
                      today,
                      room,
                      paid,
                      agreement.scaleMethod,
                  );
        return {
            ratePercent: p.ratePercent,
            currentStep: p.currentStep,
            nextStep: p.nextStep,
            nextThreshold: p.nextThreshold,
            nextRatePercent: p.nextRatePercent,
            factAmount: turnover.amount,
            missingToNext: p.missingToNext,
            goalPercent: p.goalPercent,
            amountIfEndedNow: amountIfEnded(
                turnover.scale,
                turnover.amount,
                room,
                alone ? 0 : paid,
                agreement.scaleMethod,
            ),
            amountAtGoal: unforecast
                ? null
                : amountAtGoal(agreement.scale, goal, limit, agreement.scaleMethod),
            volumeKg: turnover.volumeKg,
            unweighedAmount: turnover.unweighedAmount,
            forecastTurnover: forecast?.forecastTurnover ?? null,
            forecastBonusAmount: forecast?.forecastBonusAmount ?? null,
            dataDate: turnover.dataDate,
            assortment: turnover.assortment,
            growth: clientGrowth(turnover.growth),
            commitment: turnover.commitment,
        };
    }

    async settlements(
        ctx: RequestContext,
        agreementUuid: string,
        take?: number,
    ): Promise<Array<Record<string, unknown>>> {
        const agreement = await this.ownAgreement(ctx, agreementUuid);
        if (!agreement) return [];
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT s.uuid, s.number, s."periodFrom"::text, s."periodTo"::text, (s.amount + s."adjustmentAmount")::float8 AS amount, CASE WHEN s."erpTransferStatus" = 'posted' THEN 'posted' ELSE 'calculated' END AS status
               FROM rebate_settlement s WHERE s."agreementUuid" = $1 AND s.status <> 'returned' AND s.kind = 'regular' ORDER BY s."periodTo" DESC LIMIT $2`,
            [agreementUuid, clampTake(take)],
        );
    }
}
