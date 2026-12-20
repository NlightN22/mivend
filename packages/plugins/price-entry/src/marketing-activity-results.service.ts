import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    EntityNotFoundError,
    Logger,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import {
    Counterparty,
    CounterpartyTurnoverPort,
    type CounterpartyTurnoverFigure,
} from '@mivend/plugin-counterparty';
import { In } from 'typeorm';

import {
    minorToDecimal,
    resultLines,
    resultsWindow,
    type ResultsLine,
} from './marketing-activity-results';
import { MarketingActivityService } from './marketing-activity.service';
import type { MarketingActivityView } from './marketing-activity.types';
import { productScope } from './special-terms-economics';

const loggerCtx = 'MarketingActivityResults';
const DAY_MS = 86_400_000;

export type MarketingResultsState = 'ok' | 'not-approved' | 'not-started' | 'unavailable';

export interface MarketingActivityResults {
    state: MarketingResultsState;
    // The last day counted in each period.
    periodFrom: Date | null;
    periodTo: Date | null;
    previousFrom: Date | null;
    previousTo: Date | null;
    allProducts: boolean;
    allCustomers: boolean;
    lines: ResultsLine[];
    // Decimal amount in the channel currency; null when the activity has no sales target.
    targetSales: string | null;
    targetCurrency: string;
}

// Sales of the activity's product group and participants against the previous period; no figure is never a zero.
@Injectable()
export class MarketingActivityResultsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly activities: MarketingActivityService,
        private readonly turnover: CounterpartyTurnoverPort,
    ) {}

    async results(
        ctx: RequestContext,
        id: ID,
        allowedPriceTypeCodes: string[],
    ): Promise<MarketingActivityResults> {
        const activity = await this.activities.findOne(ctx, id, allowedPriceTypeCodes);
        if (!activity) throw new EntityNotFoundError('MarketingActivity', id);
        const scope = productScope(activity.facetCode, activity.productGroup);
        const answer = {
            periodFrom: null,
            periodTo: null,
            previousFrom: null,
            previousTo: null,
            allProducts: !scope.manufacturerId && !scope.productCategoryId,
            allCustomers: activity.scope === 'all',
            lines: [],
            targetSales:
                activity.targetSales === null ? null : minorToDecimal(activity.targetSales),
            targetCurrency: ctx.channel.defaultCurrencyCode,
        };
        if (!activity.applied) return { ...answer, state: 'not-approved' };
        const end =
            activity.stoppedAt && activity.stoppedAt < activity.periodTo
                ? activity.stoppedAt
                : activity.periodTo;
        const window = end > activity.periodFrom ? resultsWindow(activity.periodFrom, end) : null;
        if (!window) return { ...answer, state: 'not-started' };
        const dated = {
            ...answer,
            periodFrom: window.from,
            periodTo: new Date(window.to.getTime() - DAY_MS),
            previousFrom: window.previousFrom,
            previousTo: new Date(window.previousTo.getTime() - DAY_MS),
        };
        // Sales of every customer and every product say nothing about the activity.
        if (dated.allCustomers && dated.allProducts) return { ...dated, state: 'unavailable' };
        const customerErpIds = dated.allCustomers ? null : await this.erpIds(ctx, activity);
        if (customerErpIds?.length === 0) return { ...dated, state: 'unavailable' };
        const read = (from: Date, to: Date): Promise<CounterpartyTurnoverFigure[] | null> =>
            this.turnover.turnover(ctx, {
                customerErpIds,
                from,
                to,
                manufacturerId: scope.manufacturerId,
                productCategoryId: scope.productCategoryId,
            });
        try {
            // One after another: the service runs sales reads one at a time.
            const current = await read(window.from, window.to);
            const previous = current && (await read(window.previousFrom, window.previousTo));
            if (!current || !previous) return { ...dated, state: 'unavailable' };
            // A ladder's percent depends on the order, so the period's sales say nothing about its cost.
            const percent = dated.allProducts || activity.ladder ? null : activity.percent;
            return { ...dated, state: 'ok', lines: resultLines(current, previous, percent) };
        } catch (error) {
            Logger.warn(`Activity sales are unavailable: ${String(error)}`, loggerCtx);
            return { ...dated, state: 'unavailable' };
        }
    }

    // Empty when a named customer has no ERP id: a part of the participants is not their sales.
    private async erpIds(ctx: RequestContext, activity: MarketingActivityView): Promise<string[]> {
        const ids = activity.counterpartyIds ?? [];
        const found = await this.connection.getRepository(ctx, Counterparty).find({
            where: { id: In(ids) },
            select: { id: true, erpId: true },
            take: ids.length,
        });
        const erpIds = found.flatMap(c => c.erpId ?? []);
        return erpIds.length === ids.length ? erpIds : [];
    }
}
