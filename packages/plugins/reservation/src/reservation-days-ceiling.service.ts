import { Injectable } from '@nestjs/common';
import { Order, RequestContext } from '@vendure/core';
import { BranchSettingsService } from '@mivend/plugin-access-control';

import { OrderPrepaidPortRegistry } from './order-prepaid.port';
import { ceilingFor, clampToCeiling } from './reservation-days-ceiling';

// Bounds automatic reserves only: by whether the order is prepaid and its branch settings (docs/reservation-policy.md).
@Injectable()
export class ReservationDaysCeilingService {
    constructor(
        private prepaid: OrderPrepaidPortRegistry,
        private branchSettings: BranchSettingsService,
    ) {}

    async clampDays(ctx: RequestContext, order: Order, days: number): Promise<number> {
        const settings = await this.branchSettings.resolveEffective(
            ctx,
            order.customFields?.branchId ?? null,
        );
        const prepaid = await this.prepaid.isPrepaid(ctx, String(order.id));
        return clampToCeiling(days, ceilingFor(settings, prepaid));
    }
}
