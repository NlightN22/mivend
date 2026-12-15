import { Injectable } from '@nestjs/common';
import { SpecialTermsEconomicsService } from '@mivend/plugin-price-entry';
import { TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { concessionOf, grantFactsBlock } from './grant-facts';
import type { GrantApproverFacts } from './grant-facts';

const MANUFACTURER_FACET = 'manufacturer';
const CATEGORY_FACET = 'category';

export interface GrantScopeInput {
    counterpartyIds: string[];
    percent: number;
    validFrom: Date;
    validTo: Date;
    facetCode: string | null;
    facetValueCode: string | null;
}

// Facts for the approver, from the scope of the grant and the special-terms economics; what cannot be read is null.
@Injectable()
export class GrantFactsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly economics: SpecialTermsEconomicsService,
    ) {}

    async load(ctx: RequestContext, scope: GrantScopeInput): Promise<GrantApproverFacts> {
        const value = scope.facetValueCode;
        return grantFactsBlock({
            concessionEstimate: await this.estimate(ctx, scope),
            brandIds: scope.facetCode === MANUFACTURER_FACET && value ? [value] : [],
            categoryIds: scope.facetCode === CATEGORY_FACET && value ? [value] : [],
            scopeSize: await this.scopeSize(ctx, scope.counterpartyIds),
        });
    }

    private async estimate(ctx: RequestContext, scope: GrantScopeInput): Promise<number | null> {
        try {
            const figures = await this.economics.estimate(ctx, scope);
            return concessionOf(figures, ctx.channel.defaultCurrencyCode);
        } catch (error) {
            if (error instanceof UserInputError) return null;
            throw error;
        }
    }

    // A company-wide grant reaches every active counterparty.
    private async scopeSize(ctx: RequestContext, counterpartyIds: string[]): Promise<number> {
        if (counterpartyIds.length > 0) return counterpartyIds.length;
        const [row] = await ctxQuery<Array<{ count: number }>>(
            this.connection,
            ctx,
            'SELECT count(*)::int AS count FROM counterparty WHERE "isActive"',
            [],
        );
        return row?.count ?? 0;
    }
}
