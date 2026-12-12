import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

// Rebate reserve in minor units per unit of the variant, added to a floor in the same units (ADR-010); stage 2 supplies it.
export abstract class RebateReserveProvider {
    abstract unitReserves(ctx: RequestContext, variantIds: string[]): Promise<Map<string, number>>;
}

@Injectable()
export class ZeroRebateReserveProvider extends RebateReserveProvider {
    async unitReserves(): Promise<Map<string, number>> {
        return new Map();
    }
}
