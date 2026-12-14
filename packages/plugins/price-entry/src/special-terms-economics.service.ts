import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import {
    Counterparty,
    CounterpartyTurnoverPort,
    type CounterpartyMarginRequest,
    type CounterpartyTurnoverFigure,
} from '@mivend/plugin-counterparty';
import { In } from 'typeorm';

import { assertNamedParties } from './grant-party-check';
import { percentOf, previousPeriod, productScope } from './special-terms-economics';

const MAX_COUNTERPARTIES = 500;
const loggerCtx = 'SpecialTermsEconomics';

export interface SpecialTermsEconomicsInput {
    counterpartyIds: string[];
    percent: number;
    validFrom: Date;
    validTo: Date;
    facetCode?: string | null;
    facetValueCode?: string | null;
}

export interface SpecialTermsEconomics {
    available: boolean;
    periodFrom: Date;
    // The last day counted.
    periodTo: Date;
    allProducts: boolean;
    lines: Array<{ currency: string; turnover: string; cost: string }>;
}

export interface SpecialTermsSubject {
    // Null when a counterparty has no ERP id, so no figure can be complete.
    request: CounterpartyMarginRequest | null;
    answer: Pick<SpecialTermsEconomics, 'periodFrom' | 'periodTo' | 'allProducts'>;
}

// Information for the author and the card: previous turnover and what the percent of it would cost.
@Injectable()
export class SpecialTermsEconomicsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly turnover: CounterpartyTurnoverPort,
    ) {}

    // The validated, visible counterparties and the previous period every figure is counted on.
    async subject(
        ctx: RequestContext,
        input: SpecialTermsEconomicsInput,
    ): Promise<SpecialTermsSubject> {
        const ids = [...new Set(input.counterpartyIds.map(String))];
        if (ids.length === 0 || ids.length > MAX_COUNTERPARTIES) {
            throw new UserInputError(`Name from 1 to ${MAX_COUNTERPARTIES} counterparties`);
        }
        // A negative percent is a markup: the figure is then what it adds.
        const size = Math.abs(input.percent);
        const percentValid = Number.isInteger(size) && size > 0 && size <= 100;
        if (!percentValid || !(input.validTo >= input.validFrom)) {
            throw new UserInputError('The percent or the period is invalid');
        }
        await assertNamedParties(this.connection, this.accessScope, ctx, ids);
        const { from, to } = previousPeriod(input.validFrom, input.validTo);
        const scope = productScope(input.facetCode, input.facetValueCode);
        const found = await this.connection.getRepository(ctx, Counterparty).find({
            where: { id: In(ids) },
            select: { id: true, erpId: true },
            take: ids.length,
        });
        const customerErpIds = found.flatMap(c => c.erpId ?? []);
        return {
            request:
                customerErpIds.length === ids.length
                    ? {
                          customerErpIds,
                          from,
                          to,
                          manufacturerId: scope.manufacturerId,
                          productCategoryId: scope.productCategoryId,
                      }
                    : null,
            answer: {
                periodFrom: from,
                periodTo: new Date(to.getTime() - 86_400_000),
                allProducts: !scope.manufacturerId && !scope.productCategoryId,
            },
        };
    }

    async estimate(
        ctx: RequestContext,
        input: SpecialTermsEconomicsInput,
    ): Promise<SpecialTermsEconomics> {
        const { request, answer } = await this.subject(ctx, input);
        const figures = request ? await this.figures(ctx, request) : null;
        const size = Math.abs(input.percent);
        return {
            ...answer,
            available: figures !== null,
            lines: (figures ?? []).map(f => ({
                currency: f.currency,
                turnover: f.amount,
                cost: percentOf(f.amount, size),
            })),
        };
    }

    private async figures(
        ctx: RequestContext,
        request: CounterpartyMarginRequest,
    ): Promise<CounterpartyTurnoverFigure[] | null> {
        try {
            return await this.turnover.turnover(ctx, request);
        } catch (error) {
            Logger.warn(`Turnover is unavailable: ${String(error)}`, loggerCtx);
            return null;
        }
    }
}
