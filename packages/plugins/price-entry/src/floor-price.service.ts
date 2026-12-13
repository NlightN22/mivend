import { Injectable } from '@nestjs/common';
import { PriceType } from '@mivend/plugin-customer-pricing';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { floorFromPurchase } from './floor-rule';
import { PriceEntryService } from './price-entry.service';
import { RebateReserveProvider, ZeroRebateReserveProvider } from './rebate-reserve.provider';

export interface VariantFloorDetails {
    purchasePrice: number;
    floorPrice: number | null;
}

// The only place the floor is computed (see floor-rule.ts); it includes the rebate reserve per unit. A variant without a purchase entry has
// no details; one under a type without a multiplier has a purchase price but no floor.
@Injectable()
export class FloorPriceService {
    constructor(
        private connection: TransactionalConnection,
        private priceEntryService: PriceEntryService,
        private rebateReserve: RebateReserveProvider = new ZeroRebateReserveProvider(),
    ) {}

    async detailsForVariants(
        ctx: RequestContext,
        variantIds: string[],
    ): Promise<Map<string, VariantFloorDetails>> {
        const purchaseType = await this.connection
            .getRepository(ctx, PriceType)
            .findOne({ where: { isPurchase: true, isActive: true } });
        if (!purchaseType) return new Map();
        const purchase = await this.priceEntryService.getForVariants(
            ctx,
            variantIds,
            purchaseType.code,
        );
        const multiplier = purchaseType.ceilingMultiplier;
        const reserves = multiplier
            ? await this.rebateReserve.unitReserves(ctx, variantIds)
            : new Map<string, number>();
        for (const reserve of reserves.values()) {
            if (!Number.isInteger(reserve) || reserve < 0) {
                throw new Error(
                    `Rebate reserve must be a non-negative whole minor-unit amount, got ${reserve}`,
                );
            }
        }
        const details = new Map<string, VariantFloorDetails>();
        for (const [variantId, purchasePrice] of purchase) {
            details.set(variantId, {
                purchasePrice,
                floorPrice: multiplier
                    ? floorFromPurchase(purchasePrice, multiplier) + (reserves.get(variantId) ?? 0)
                    : null,
            });
        }
        return details;
    }

    async forVariants(ctx: RequestContext, variantIds: string[]): Promise<Map<string, number>> {
        const floor = new Map<string, number>();
        for (const [variantId, d] of await this.detailsForVariants(ctx, variantIds)) {
            if (d.floorPrice !== null) floor.set(variantId, d.floorPrice);
        }
        return floor;
    }
}
