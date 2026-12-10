import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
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

import { buildLimitContext } from './contract-limit-context';
import type { LimitChangeContext } from './contract-limit-context';
import { CreditQualityService } from './credit-quality.service';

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
        const contract = await this.edits.findVisible(ctx, contractId);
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
                ? this.series.forCounterparty(ctx, counterparty.erpId, currency)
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
