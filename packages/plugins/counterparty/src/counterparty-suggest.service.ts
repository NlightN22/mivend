import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    applySuggest,
    clampSuggestLimit,
    dedupeSuggestions,
    getRawManyBounded,
    suggestFetchLimit,
} from 'shared';

import {
    counterpartyGroupSuggestSpec,
    counterpartySuggestPrefix,
    counterpartySuggestSpec,
} from './counterparty-list-query';
import { suggestGroupTokens } from './counterparty-group-suggest';
import { CounterpartyService } from './counterparty.service';

export const MANAGER_OPTIONS_CEILING = 1000;

export interface CounterpartyManagerOption {
    erpId: string;
    name: string;
}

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
        const qb = await this.counterparties.visibleFilteredQb(ctx, {}, true);
        if (group) return suggestGroupTokens(qb, text, take);
        applySuggest(qb, spec, text);
        const rows = await qb
            .limit(suggestFetchLimit(spec, take))
            .getRawMany<{ value: string | null }>();
        return dedupeSuggestions(rows, take);
    }

    // The managers the caller's visible counterparties really have, named like the list names them (administrator, else ERP user, else the id).
    async managerOptions(ctx: RequestContext): Promise<CounterpartyManagerOption[]> {
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {}, true))
            .select('c.managerErpId', 'erpId')
            .addSelect(
                `COALESCE((SELECT NULLIF(trim(concat_ws(' ', a."firstName", a."lastName")), '') FROM administrator a
                    WHERE a."customFieldsErpid" = c."managerErpId" AND a."deletedAt" IS NULL LIMIT 1),
                  (SELECT NULLIF(eu."fullName", '') FROM erp_user eu WHERE eu."erpId" = c."managerErpId" LIMIT 1),
                  c."managerErpId")`,
                'name',
            )
            .andWhere(`c."managerErpId" <> ''`)
            .groupBy('c.managerErpId')
            .orderBy('name', 'ASC');
        return getRawManyBounded<CounterpartyManagerOption>(qb, MANAGER_OPTIONS_CEILING);
    }
}
