import { Injectable } from '@nestjs/common';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    applySuggest,
    clampSuggestLimit,
    dedupeSuggestions,
    suggestFetchLimit,
    type SuggestSpec,
} from 'shared';
import { CounterpartyService } from '@mivend/plugin-counterparty';

import { SettlementDocumentEntry } from './entities/settlement-document-entry.entity';
import { SettlementDocumentType } from './entities/settlement-document-type.entity';
import { SettlementDocument } from './entities/settlement-document.entity';
import { settlementSuggestPrefix, settlementSuggestSpec } from './settlement-list-query';

type Visible = { sql: string; params: Record<string, unknown> } | null;

// Typeahead for the list filters: only values the caller's own list can show (same visibility scope).
@Injectable()
export class SettlementSuggestService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    async suggest(
        ctx: RequestContext,
        field: string,
        prefix: string,
        limit?: number | null,
    ): Promise<string[]> {
        const spec = settlementSuggestSpec(field);
        const text = settlementSuggestPrefix(prefix);
        const take = clampSuggestLimit(limit);
        if (field === 'contract') return this.suggestContracts(ctx, spec, text, take);
        const visible = await this.counterparties.visibleErpIdsSql(ctx, true);
        const qb = this.sourceQuery(ctx, field, visible);
        applySuggest(qb, spec, text);
        const rows = await qb
            .limit(suggestFetchLimit(spec, take))
            .getRawMany<{ value: string | null }>();
        return dedupeSuggestions(rows, take);
    }

    // Contracts are keyed by the local counterparty id, not the ERP id the documents use.
    private async suggestContracts(
        ctx: RequestContext,
        spec: SuggestSpec,
        text: string,
        take: number,
    ): Promise<string[]> {
        const qb = this.connection
            .getRepository(ctx, SettlementDocument)
            .manager.createQueryBuilder()
            .from('contract', 'k');
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        if (visible) qb.andWhere(`"k"."counterpartyId" IN (${visible.sql})`, visible.params);
        applySuggest(qb, spec, text);
        const rows = await qb
            .limit(suggestFetchLimit(spec, take))
            .getRawMany<{ value: string | null }>();
        return dedupeSuggestions(rows, take);
    }

    private sourceQuery(
        ctx: RequestContext,
        field: string,
        visible: Visible,
    ): SelectQueryBuilder<ObjectLiteral> {
        if (field === 'customer') {
            const qb = this.connection
                .getRepository(ctx, SettlementDocument)
                .manager.createQueryBuilder()
                .from('counterparty', 'cp');
            return this.scoped(qb, '"cp"."erpId"', visible);
        }
        const qb = this.connection
            .getRepository(ctx, SettlementDocument)
            .createQueryBuilder('d')
            .innerJoin(SettlementDocumentEntry, 'e', '"e"."documentId" = "d"."id"')
            .leftJoin(
                SettlementDocumentType,
                'st',
                '"st"."documentType" = "d"."documentType" AND NOT "st"."isDeleted"',
            );
        return this.scoped(qb, '"e"."counterpartyErpId"', visible);
    }

    private scoped(
        qb: SelectQueryBuilder<ObjectLiteral>,
        erpIdSql: string,
        visible: Visible,
    ): SelectQueryBuilder<ObjectLiteral> {
        if (!visible) return qb;
        return qb.andWhere(`${erpIdSql} IN (${visible.sql})`, visible.params);
    }
}
