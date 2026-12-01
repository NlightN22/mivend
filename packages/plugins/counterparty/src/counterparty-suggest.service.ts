import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { applySuggest, clampSuggestLimit, dedupeSuggestions, suggestFetchLimit } from 'shared';

import {
    counterpartyGroupSuggestSpec,
    counterpartySuggestPrefix,
    counterpartySuggestSpec,
} from './counterparty-list-query';
import { suggestGroupTokens } from './counterparty-group-suggest';
import { CounterpartyService } from './counterparty.service';

// Typeahead for the list filter: only values of counterparties the caller's own list can show.
@Injectable()
export class CounterpartySuggestService {
    constructor(private readonly counterparties: CounterpartyService) {}

    async suggest(
        ctx: RequestContext,
        field: string,
        prefix: string,
        limit?: number | null,
        group?: boolean | null,
    ): Promise<string[]> {
        const spec = group ? counterpartyGroupSuggestSpec(field) : counterpartySuggestSpec(field);
        const text = counterpartySuggestPrefix(prefix);
        const take = clampSuggestLimit(limit);
        const qb = await this.counterparties.visibleFilteredQb(ctx, {});
        if (group) return suggestGroupTokens(qb, text, take);
        applySuggest(qb, spec, text);
        const rows = await qb
            .limit(suggestFetchLimit(spec, take))
            .getRawMany<{ value: string | null }>();
        return dedupeSuggestions(rows, take);
    }
}
