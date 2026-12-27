import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { applySuggest, clampSuggestLimit, dedupeSuggestions, suggestFetchLimit } from 'shared';
import { CounterpartyService } from '@mivend/plugin-counterparty';

import { CustomerClaimErp } from '../erp-documents/customer-claim-erp.entity';
import { erpDocumentSuggestPrefix, erpDocumentSuggestSpec } from './erp-document-list-query';

// Typeahead for the ERP document filters: contracts of counterparties the caller may list, organizations as listed.
@Injectable()
export class ErpDocumentSuggestService {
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
        const spec = erpDocumentSuggestSpec(field);
        const text = erpDocumentSuggestPrefix(prefix);
        const take = clampSuggestLimit(limit);
        const qb = await this.source(ctx, field);
        applySuggest(qb, spec, text);
        const rows = await qb
            .limit(suggestFetchLimit(spec, take))
            .getRawMany<{ value: string | null }>();
        return dedupeSuggestions(rows, take);
    }

    private async source(
        ctx: RequestContext,
        field: string,
    ): Promise<SelectQueryBuilder<ObjectLiteral>> {
        const manager = this.connection.getRepository(ctx, CustomerClaimErp).manager;
        if (field === 'organization') {
            return manager
                .createQueryBuilder()
                .from('organization_requisites', 'org')
                .where(`"org"."legalName" <> ''`);
        }
        const qb = manager
            .createQueryBuilder()
            .from('contract', 'ct')
            .where(`"ct"."name" IS NOT NULL AND "ct"."name" <> ''`);
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        if (visible) qb.andWhere(`"ct"."counterpartyId" IN (${visible.sql})`, visible.params);
        return qb;
    }
}
