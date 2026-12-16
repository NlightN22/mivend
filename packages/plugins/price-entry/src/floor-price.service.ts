import { Injectable, Logger } from '@nestjs/common';
import { PriceType } from '@mivend/plugin-customer-pricing';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { RebateReserveUnreadableError } from '@mivend/plugin-rebate';

import { floorFromPurchase } from './floor-rule';
import { PriceEntryService } from './price-entry.service';
import {
    RebateReserveProvider,
    ZeroRebateReserveProvider,
    type UnitReserve,
} from './rebate-reserve.provider';
import { loggerCtx } from './types';

export interface VariantFloorDetails {
    purchasePrice: number;
    floorPrice: number | null;
    // Included in floorPrice; the floor before it is floorPrice - rebateReserve.
    rebateReserve: number;
    rebateRefs: UnitReserve['refs'];
}

// The only place the floor is computed (see floor-rule.ts); with counterparties it includes their rebate reserve per unit, without them none.
// No purchase entry: no details; no multiplier, or an unreadable rebate scale: a purchase price but no floor (fails closed to approval).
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
        counterpartyIds: number[] = [],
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
        const bases = new Map<string, number>();
        if (multiplier) {
            for (const [id, price] of purchase) bases.set(id, floorFromPurchase(price, multiplier));
        }
        let reserves = new Map<string, UnitReserve>();
        let unreadable = false;
        try {
            reserves = await this.rebateReserve.unitReserves(ctx, counterpartyIds, bases);
        } catch (error) {
            if (!(error instanceof RebateReserveUnreadableError)) throw error;
            unreadable = true;
            Logger.warn(`Floor withheld: ${error.message}`, loggerCtx);
        }
        for (const { reserve } of reserves.values()) {
            if (!Number.isInteger(reserve) || reserve < 0) {
                throw new Error(
                    `Rebate reserve must be a non-negative whole minor-unit amount, got ${reserve}`,
                );
            }
        }
        const details = new Map<string, VariantFloorDetails>();
        for (const [variantId, purchasePrice] of purchase) {
            const unit = reserves.get(variantId);
            const withFloor = multiplier && !unreadable;
            details.set(variantId, {
                purchasePrice,
                floorPrice: withFloor ? (bases.get(variantId) ?? 0) + (unit?.reserve ?? 0) : null,
                rebateReserve: withFloor ? (unit?.reserve ?? 0) : 0,
                rebateRefs: withFloor ? (unit?.refs ?? []) : [],
            });
        }
        return details;
    }

    async forVariants(
        ctx: RequestContext,
        variantIds: string[],
        counterpartyIds: number[] = [],
    ): Promise<Map<string, number>> {
        const floor = new Map<string, number>();
        for (const [variantId, d] of await this.detailsForVariants(
            ctx,
            variantIds,
            counterpartyIds,
        )) {
            if (d.floorPrice !== null) floor.set(variantId, d.floorPrice);
        }
        return floor;
    }
}
