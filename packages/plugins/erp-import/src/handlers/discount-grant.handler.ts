import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { DiscountGrantSeedService } from '@mivend/plugin-price-entry';
import type { DiscountGrantRecord } from '../types';

@Injectable()
export class DiscountGrantHandler {
    constructor(private readonly seeds: DiscountGrantSeedService) {}

    async upsert(ctx: RequestContext, record: DiscountGrantRecord): Promise<void> {
        await this.seeds.seed(ctx, {
            key: record.erpId,
            counterpartyErpIds: record.counterpartyErpIds,
            priceTypeCode: record.priceTypeCode,
            percent: record.percent,
            validFrom: record.validFrom,
            validTo: record.validTo,
            justification: record.justification,
            decision: record.decision,
        });
    }
}
