import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { clampSkip, clampTake, getPageAndCount, type ListFilter, type ListSort } from 'shared';

import { applyCounterpartyVisibilityScope } from './counterparty-visibility';
import {
    CREDIT_TERM_ALIAS,
    applyCreditTermFilter,
    applyCreditTermSort,
} from './credit-term-request-list-query';
import { Counterparty } from './entities/counterparty.entity';
import { CreditTermRequest } from './entities/credit-term-request.entity';
import type { CreditTermExtensionView } from './credit-term.service';

export interface CreditTermListOptions {
    take?: number;
    skip?: number;
    filter?: ListFilter;
    sort?: ListSort;
}

export interface CreditTermExtensionPage {
    items: CreditTermExtensionView[];
    totalItems: number;
}

// Only requests of counterparties the caller may see; the filter narrows on top of that scope.
@Injectable()
export class CreditTermRequestListService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
    ) {}

    async list(
        ctx: RequestContext,
        options: CreditTermListOptions,
    ): Promise<CreditTermExtensionPage> {
        const visible = this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select('c."erpId"');
        await applyCounterpartyVisibilityScope(this.accessScope, ctx, visible, true);
        const qb = this.connection
            .getRepository(ctx, CreditTermRequest)
            .createQueryBuilder(CREDIT_TERM_ALIAS)
            .where(`${CREDIT_TERM_ALIAS}."counterpartyErpId" IN (${visible.getQuery()})`)
            .setParameters(visible.getParameters());
        applyCreditTermFilter(qb, options.filter);
        applyCreditTermSort(qb, options.sort);
        const page = await getPageAndCount(qb, clampTake(options.take), clampSkip(options.skip));
        const names = await this.names(ctx, page.items);
        return {
            totalItems: page.totalItems,
            items: page.items.map(r => ({
                id: r.uuid,
                number: r.number,
                status: r.status,
                counterpartyErpId: r.counterpartyErpId,
                counterpartyName: names.get(r.counterpartyErpId) ?? null,
                currentTermDays: r.payload.currentTermDays,
                requestedExtraDays: r.payload.requestedExtraDays,
                requestedAmount: r.payload.requestedAmount,
                justification: r.payload.justification,
                statusReason: r.statusReason,
                createdAt: r.createdAt,
                decidedAt: r.decidedAt,
            })),
        };
    }

    private async names(
        ctx: RequestContext,
        rows: CreditTermRequest[],
    ): Promise<Map<string, string>> {
        const erpIds = [...new Set(rows.map(r => r.counterpartyErpId))];
        if (erpIds.length === 0) return new Map();
        const found = await this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select([
                'c."erpId" AS "erpId"',
                `COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name`,
            ])
            .where('c."erpId" IN (:...erpIds)', { erpIds })
            .limit(erpIds.length)
            .getRawMany<{ erpId: string; name: string }>();
        return new Map(found.map(f => [f.erpId, f.name]));
    }
}
