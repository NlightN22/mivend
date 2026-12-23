import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { RebateReserveRateService, type RebateReserveRef } from '@mivend/plugin-rebate';
import { ctxQuery, ctxQueryBounded, KEYSET_CEILING } from 'shared';

import { BelowFloorExemptionService } from './below-floor-exemption.service';
import { reserveFromBase } from './floor-reserve';

export interface UnitReserve {
    reserve: number;
    refs: RebateReserveRef[];
}

// The rebate reserve in minor units per unit of the variant (ADR-010): the part of the floor that pays the highest rebate the partner can still earn.
export abstract class RebateReserveProvider {
    abstract unitReserves(
        ctx: RequestContext,
        counterpartyIds: number[],
        floorBases: Map<string, number>,
    ): Promise<Map<string, UnitReserve>>;
}

@Injectable()
export class ZeroRebateReserveProvider extends RebateReserveProvider {
    async unitReserves(): Promise<Map<string, UnitReserve>> {
        return new Map();
    }
}

@Injectable()
export class LiveRebateReserveProvider extends RebateReserveProvider {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly rates: RebateReserveRateService,
        private readonly exemption: BelowFloorExemptionService,
    ) {
        super();
    }

    async unitReserves(
        ctx: RequestContext,
        allCounterpartyIds: number[],
        floorBases: Map<string, number>,
    ): Promise<Map<string, UnitReserve>> {
        const reserves = new Map<string, UnitReserve>();
        if (allCounterpartyIds.length === 0 || floorBases.size === 0) return reserves;
        const lifted = await this.exemption.exempt(ctx, allCounterpartyIds);
        const counterpartyIds = allCounterpartyIds.filter(id => !lifted.has(id));
        if (counterpartyIds.length === 0) return reserves;
        const partners = await this.partnersOf(ctx, counterpartyIds);
        if (partners.length === 0) return reserves;
        const products = await this.productsOf(ctx, [...floorBases.keys()]);
        const rates = await this.rates.maxRates(ctx, partners, products);
        for (const [variantId, rate] of rates) {
            const reserve = reserveFromBase(floorBases.get(variantId) ?? 0, rate.ppm);
            if (reserve > 0) reserves.set(variantId, { reserve, refs: rate.refs });
        }
        return reserves;
    }

    private async partnersOf(ctx: RequestContext, counterpartyIds: number[]): Promise<string[]> {
        const rows = await ctxQueryBounded<{ uuid: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT p.uuid FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
              WHERE pc."counterpartyId" = ANY($1::int[])
                AND pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)`,
            [counterpartyIds],
            KEYSET_CEILING,
        );
        return rows.map(r => r.uuid);
    }

    private async productsOf(
        ctx: RequestContext,
        variantIds: string[],
    ): Promise<Map<string, number>> {
        const rows = await ctxQuery<Array<{ id: string; productId: number }>>(
            this.connection,
            ctx,
            `SELECT id::text AS id, "productId" FROM product_variant WHERE id = ANY($1::int[])`,
            [variantIds.map(Number)],
        );
        return new Map(rows.map(r => [r.id, Number(r.productId)]));
    }
}
