import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { applySuggest, clampSuggestLimit, normalizeSuggestPrefix } from 'shared';
import type { ListQueryConfig, SuggestSpec } from 'shared';

import { CounterpartyService } from './counterparty.service';
import { TradingPoint } from './entities/trading-point.entity';

export interface TradingPointSuggestion {
    id: string;
    name: string;
}

const SPEC: SuggestSpec = { valueSql: 'tp.name', searchKeySql: 'tp."searchKey"' };
const PREFIX_CONFIG = { fields: {} } as unknown as ListQueryConfig;

// Typeahead for trading point filters: only points of counterparties the caller's own list can show.
@Injectable()
export class TradingPointSuggestService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    async suggest(
        ctx: RequestContext,
        prefix: string,
        limit?: number | null,
    ): Promise<TradingPointSuggestion[]> {
        const text = normalizeSuggestPrefix(PREFIX_CONFIG, prefix);
        const qb = this.connection.getRepository(ctx, TradingPoint).createQueryBuilder('tp');
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        if (visible)
            qb.andWhere(`CAST(tp."counterpartyId" AS text) IN (${visible.sql})`, visible.params);
        applySuggest(qb, SPEC, text);
        qb.addSelect('CAST(tp.id AS text)', 'id').addSelect(
            '(SELECT c."shortName" FROM counterparty c WHERE CAST(c.id AS text) = CAST(tp."counterpartyId" AS text))',
            'customer',
        );
        const rows = await qb
            .addOrderBy('tp.id')
            .limit(clampSuggestLimit(limit))
            .getRawMany<{ id: string; value: string; customer: string | null }>();
        // Points often share a name; the customer tells them apart in the picker.
        return rows.map(r => ({
            id: r.id,
            name: r.customer ? `${r.value} · ${r.customer}` : r.value,
        }));
    }
}
