import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyFinanceService, FINANCE_MAX_COUNTERPARTIES } from '@mivend/plugin-settlement';
import { QueryTooLargeError, ctxQueryBounded } from 'shared';

import { aggregatePartnerFinance, type FinanceCounterpartyRef } from './partner-finance-rules';
import { PartnerReadService } from './partner-read.service';
import type { PartnerFinanceDto } from './types';

// Ledger figures of a partner are the sum over its visible open counterparties, read in one batch; hidden ones never count.
@Injectable()
export class PartnerFinanceService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly finance: CounterpartyFinanceService,
    ) {}

    async read(ctx: RequestContext, partnerId: number): Promise<PartnerFinanceDto | null> {
        const partner = await this.partners.get(ctx, partnerId);
        if (!partner) return null;
        const links = await this.partners.visibleLinks(ctx, [Number(partner.id)]);
        if (links.length > FINANCE_MAX_COUNTERPARTIES)
            throw new QueryTooLargeError(FINANCE_MAX_COUNTERPARTIES);
        const ids = links.map(l => String(l.counterpartyId));
        const [refs, batch, exchangeAsOf] = await Promise.all([
            this.refs(ctx, ids),
            this.finance.read(ctx, ids),
            this.finance.exchangeAsOf(ctx),
        ]);
        return aggregatePartnerFinance({
            partnerId: String(partner.id),
            limitCurrency: ctx.channel.defaultCurrencyCode,
            partnerLimit: partner.creditLimitAmount,
            counterparties: refs,
            ledger: batch.rows,
            aging: batch.aging,
            exchangeAsOf,
        });
    }

    private async refs(ctx: RequestContext, ids: string[]): Promise<FinanceCounterpartyRef[]> {
        if (ids.length === 0) return [];
        const rows = await ctxQueryBounded<{
            id: number;
            name: string;
            inn: string | null;
            isActive: boolean;
            creditLimit: string | null;
        }>(
            this.connection,
            ctx,
            `SELECT c.id, c."shortName" AS name, c.inn, c."isActive", c."creditLimit"
             FROM counterparty c WHERE c.id = ANY($1::int[]) ORDER BY c."shortName", c.id`,
            [ids],
            FINANCE_MAX_COUNTERPARTIES,
        );
        return rows.map(r => ({
            counterpartyId: String(r.id),
            name: r.name,
            inn: r.inn,
            isActive: r.isActive,
            creditLimit: r.creditLimit,
        }));
    }
}
