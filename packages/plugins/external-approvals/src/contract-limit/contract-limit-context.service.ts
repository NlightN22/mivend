import { Injectable } from '@nestjs/common';
import { Logger, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ClientTurnoverSeriesService } from '@mivend/plugin-analytics';
import { ContractEditService } from '@mivend/plugin-counterparty';
import { OpenDeferredExposureService } from '@mivend/plugin-deferred-payment';
import {
    ContractLimitStateService,
    counterpartyFigures,
    minorToNumber,
} from '@mivend/plugin-partners';
import { toAlphaCurrency } from 'shared';

import { loggerCtx } from '../types';

import { buildLimitContext } from './contract-limit-context';
import type { LimitChangeContext } from './contract-limit-context';
import { CreditQualityService } from './credit-quality.service';
import { withinBudget } from './within-budget';

// Analytics answers one sales call at a time, so the chart may not hold up the figures for long.
export const SERIES_BUDGET_MS = 8_000;

// Open deferred orders are in the channel currency: for a contract in another currency they are left out.
// Same scope as the limit change preview: a contract of a client the actor may not change is not found.
@Injectable()
export class ContractLimitContextService {
    constructor(
        private readonly edits: ContractEditService,
        private readonly states: ContractLimitStateService,
        private readonly quality: CreditQualityService,
        private readonly exposure: OpenDeferredExposureService,
        private readonly series: ClientTurnoverSeriesService,
    ) {}

    async forContract(ctx: RequestContext, contractId: string): Promise<LimitChangeContext> {
        const contract = await this.edits.findVisible(ctx, contractId, true);
        if (!contract) throw new UserInputError('Contract not found');
        const counterparty = await this.edits.writableCounterparty(ctx, contract.counterpartyId);
        const currency = contract.currency
            ? toAlphaCurrency(contract.currency)
            : ctx.channel.defaultCurrencyCode;
        const [state, picture, openDeferred, series] = await Promise.all([
            this.states.load(ctx, counterparty),
            this.quality.withMetrics(ctx, Number(counterparty.id), currency),
            currency === ctx.channel.defaultCurrencyCode
                ? this.exposure.sumUnconfirmedRubles(ctx, counterparty.id, 0)
                : Promise.resolve(null),
            counterparty.erpId
                ? withinBudget(
                      this.series.forCounterparty(ctx, counterparty.erpId, currency),
                      SERIES_BUDGET_MS,
                      () => Logger.warn('Client turnover series left out: too slow', loggerCtx),
                  )
                : Promise.resolve(null),
        ]);
        return buildLimitContext({
            currency,
            quality: picture.quality,
            metrics: picture.metrics,
            openDeferred,
            poolLimit: minorToNumber(counterpartyFigures(state.states).poolMinor),
            series,
        });
    }
}
