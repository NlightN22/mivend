import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { CounterpartyMarginPort } from '@mivend/plugin-counterparty';

import { paybackGrowth } from './special-terms-economics';
import {
    SpecialTermsEconomicsService,
    type SpecialTermsEconomics,
    type SpecialTermsEconomicsInput,
} from './special-terms-economics.service';

export interface SpecialTermsPayback extends Pick<
    SpecialTermsEconomics,
    'periodFrom' | 'periodTo' | 'allProducts'
> {
    state: 'ok' | 'not_payable' | 'unavailable';
    growthPercent: string | null;
    linesTotal: number;
    linesWithCost: number;
    linesEstimated: number;
}

// The growth reveals the margin, so it needs the right of confidential prices too.
@Injectable()
export class SpecialTermsPaybackService {
    constructor(
        private readonly economics: SpecialTermsEconomicsService,
        private readonly margin: CounterpartyMarginPort,
    ) {}

    async estimate(
        ctx: RequestContext,
        input: SpecialTermsEconomicsInput,
    ): Promise<SpecialTermsPayback> {
        const rights = [
            CustomPermission.ReadAnalytics.Permission,
            CustomPermission.ReadConfidentialPriceTypes.Permission,
        ];
        if (!rights.every(right => ctx.userHasPermissions([right]))) throw new ForbiddenError();
        const { request, answer } = await this.economics.subject(ctx, input);
        // A markup concedes nothing, so there is nothing to pay back.
        const figure = request && input.percent > 0 ? await this.margin.margin(ctx, request) : null;
        const growth = figure
            ? paybackGrowth(figure.revenue, figure.profit, input.percent)
            : { state: 'unavailable' as const };
        return {
            ...answer,
            state: growth.state,
            growthPercent: 'growthPercent' in growth ? growth.growthPercent : null,
            linesTotal: figure?.linesTotal ?? 0,
            linesWithCost: figure?.linesWithCost ?? 0,
            linesEstimated: figure?.linesEstimated ?? 0,
        };
    }
}
