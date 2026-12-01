import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CreditTermSeedService } from '@mivend/plugin-counterparty';
import type { CreditTermExtensionRecord } from '../types';

@Injectable()
export class CreditTermExtensionHandler {
    constructor(private readonly seeds: CreditTermSeedService) {}

    async upsert(ctx: RequestContext, record: CreditTermExtensionRecord): Promise<void> {
        await this.seeds.seed(ctx, {
            key: record.erpId,
            counterpartyErpId: record.counterpartyErpId,
            requestedExtraDays: record.requestedExtraDays,
            requestedAmount: record.requestedAmount ?? null,
            justification: record.justification,
            decision: record.decision,
        });
    }
}
