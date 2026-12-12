import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

// The rebate reserve per unit that the floor must cover (ADR-010); stage 2 supplies the real one.
export abstract class RebateReserveProvider {
    abstract unitReserves(ctx: RequestContext, variantIds: string[]): Promise<Map<string, number>>;
}

@Injectable()
export class ZeroRebateReserveProvider extends RebateReserveProvider {
    async unitReserves(): Promise<Map<string, number>> {
        return new Map();
    }
}
