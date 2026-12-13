import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, ctxQuery } from 'shared';

import { progressOf, type RebateScaleStep } from './rebate-scale';
import { RebateFactPort } from './rebate-fact-source';

const PUBLISHED = `a."publishedToClient" = true AND a.status IN ('active', 'suspended', 'ended')`;

export interface ClientRebateProgress {
    ratePercent: number;
    currentStep: number | null;
    nextStep: number | null;
    nextRatePercent: number | null;
    dataDate: Date;
}

// What a signed-in customer may see: published terms of its own partner, never another counterparty's figures:
// no turnover total, no distance to the next step and no goal percent, each of which would reveal the others' share.
// The step reached is shown (it is a band of the agreed scale); see docs/rebate.md.
@Injectable()
export class RebateClientReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
    ) {}

    private async partnerOf(ctx: RequestContext): Promise<string | null> {
        if (!ctx.activeUserId) return null;
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT p.uuid FROM customer cu
               JOIN partner_counterparty pc ON pc."counterpartyId"::text = cu."customFieldsCounterpartyid"::text
                AND pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)
               JOIN partner p ON p.id = pc."partnerId"
              WHERE cu."userId" = $1 AND cu."deletedAt" IS NULL LIMIT 1`,
            [ctx.activeUserId],
        );
        return row?.uuid ?? null;
    }

    async agreements(ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        const partner = await this.partnerOf(ctx);
        if (!partner) return [];
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT a.uuid, a.number, a.status, a.currency, a."periodFrom"::text, a."periodTo"::text, a."settlementInterval", a.metric,
                    a.scale, a."limitAmount"::float8 AS "limitAmount", a."goalAmount"::float8 AS "goalAmount"
               FROM rebate_agreement a WHERE a."partnerUuid" = $1 AND ${PUBLISHED} ORDER BY a.id DESC LIMIT 100`,
            [partner],
        );
    }

    private async ownAgreement(
        ctx: RequestContext,
        agreementUuid: string,
    ): Promise<{
        partnerUuid: string;
        currency: string;
        periodFrom: string;
        periodTo: string;
        scale: RebateScaleStep[];
        goalAmount: string | null;
    } | null> {
        const partner = await this.partnerOf(ctx);
        if (!partner) return null;
        const [row] = await ctxQuery<
            Array<{
                partnerUuid: string;
                currency: string;
                periodFrom: string;
                periodTo: string;
                scale: RebateScaleStep[];
                goalAmount: string | null;
            }>
        >(
            this.connection,
            ctx,
            `SELECT a."partnerUuid", a.currency, a."periodFrom"::text, a."periodTo"::text, a.scale, a."goalAmount"::text AS "goalAmount"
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
        const turnover = await this.facts.turnover(
            ctx,
            agreement.partnerUuid,
            agreement.currency,
            agreement.periodFrom,
            to,
        );
        if (!turnover) return null;
        const goal = agreement.goalAmount === null ? null : Number(agreement.goalAmount);
        const p = progressOf(agreement.scale, turnover.amount, goal);
        return {
            ratePercent: p.ratePercent,
            currentStep: p.currentStep,
            nextStep: p.nextStep,
            nextRatePercent: p.nextRatePercent,
            dataDate: turnover.dataDate,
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
            `SELECT s.uuid, s.number, s."periodFrom"::text, s."periodTo"::text, s.amount::float8 AS amount, CASE WHEN s."erpTransferStatus" = 'posted' THEN 'posted' ELSE 'calculated' END AS status
               FROM rebate_settlement s WHERE s."agreementUuid" = $1 ORDER BY s."periodTo" DESC LIMIT $2`,
            [agreementUuid, clampTake(take)],
        );
    }
}
