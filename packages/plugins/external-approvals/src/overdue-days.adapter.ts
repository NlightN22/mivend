import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { SettlementShopService } from '@mivend/plugin-settlement';

// The one place that decides what overdueDays means; swap it here if the 1C rule changes.
@Injectable()
export class OverdueDaysAdapter {
    constructor(private readonly settlement: SettlementShopService) {}

    async daysFor(ctx: RequestContext, counterpartyId: string): Promise<number> {
        const overdue = await this.settlement.overdue(ctx, counterpartyId);
        return Math.max(0, Math.trunc(overdue.oldestDays ?? 0));
    }
}
