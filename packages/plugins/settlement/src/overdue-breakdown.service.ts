import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';

import { buildOverdueBreakdown, type OverdueBreakdown } from './overdue-breakdown';
import { SettlementShopService } from './settlement-shop.service';
import type { OverdueDocument } from './settlement-shop.types';

const MAX_DOCUMENTS = 50;

// The same ledger source as the approval request (balance cards and overdue documents), so the figures match.
@Injectable()
export class OverdueBreakdownService {
    constructor(private readonly shop: SettlementShopService) {}

    async breakdown(ctx: RequestContext, counterpartyId: string): Promise<OverdueBreakdown> {
        return buildOverdueBreakdown(await this.shop.balanceCards(ctx, counterpartyId), new Date());
    }

    documents(
        ctx: RequestContext,
        counterpartyId: string,
        contractId: string,
    ): Promise<OverdueDocument[]> {
        return this.shop.overdueDocuments(ctx, counterpartyId, MAX_DOCUMENTS, contractId);
    }
}
