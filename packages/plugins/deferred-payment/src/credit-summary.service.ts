import { Injectable } from '@nestjs/common';
import { ID, RequestContext } from '@vendure/core';

import { OpenDeferredExposureService } from './open-deferred-exposure.service';
import { PartnerCreditExposureService } from './partner-credit-exposure.service';

export interface CreditSummary {
    level: 'partner' | 'counterparty';
    hasCredit: boolean;
    limit: number;
    used: number;
    available: number;
}

// The figures the order check uses (limit, used, available, deciding level), for the cards (ADR-008, #542).
@Injectable()
export class CreditSummaryService {
    constructor(
        private readonly partnerCredit: PartnerCreditExposureService,
        private readonly openExposure: OpenDeferredExposureService,
    ) {}

    async forCounterparty(
        ctx: RequestContext,
        counterparty: {
            id: ID;
            creditLimit: number | string;
            creditBalance: number | string;
            paymentDelayDays: number | string;
        },
    ): Promise<CreditSummary> {
        const link = await this.partnerCredit.limitFor(ctx, counterparty.id);
        if (link) {
            const used = await this.partnerCredit.usedFor(ctx, link.partnerId, 0);
            const hasCredit = link.limitRubles > 0 && Number(counterparty.paymentDelayDays) > 0;
            return this.figures('partner', hasCredit, link.limitRubles, used);
        }
        const open = await this.openExposure.sumUnconfirmedRubles(ctx, counterparty.id, 0);
        const limit = Number(counterparty.creditLimit);
        const hasCredit = limit > 0 && Number(counterparty.paymentDelayDays) > 0;
        return this.figures(
            'counterparty',
            hasCredit,
            limit,
            Number(counterparty.creditBalance) + open,
        );
    }

    async forPartner(ctx: RequestContext, partnerId: number): Promise<CreditSummary | null> {
        const link = await this.partnerCredit.limitOfPartner(ctx, partnerId);
        if (!link) return null;
        const used = await this.partnerCredit.usedFor(ctx, partnerId, 0);
        return this.figures('partner', link.limitRubles > 0, link.limitRubles, used);
    }

    private figures(
        level: CreditSummary['level'],
        hasCredit: boolean,
        limit: number,
        used: number,
    ): CreditSummary {
        return { level, hasCredit, limit, used, available: limit - used };
    }
}
