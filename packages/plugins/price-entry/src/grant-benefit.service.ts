import { Injectable } from '@nestjs/common';
import { Product, RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { In, IsNull } from 'typeorm';
import { ctxQuery } from 'shared';

import { fixedPriceApprovalPercent } from './benefit-approval-percent';
import { benefitTypeOf, isQuantityBenefit } from './discount-benefit';
import type { DiscountGrantInput } from './discount-grant.types';
import { mechanicProductIds, productErpIds } from './quantity-mechanic';
import { GrantFloorScanService } from './grant-floor-scan.service';

// The parts of a filing that only terms setting a price have.
@Injectable()
export class GrantBenefitService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scan: GrantFloorScanService,
    ) {}

    async assertProducts(
        ctx: RequestContext,
        productIds: string[] | null | undefined,
    ): Promise<void> {
        const ids = [...new Set((productIds ?? []).map(Number))];
        if (ids.length === 0) return;
        const known = await this.connection
            .getRepository(ctx, Product)
            .count({ where: { id: In(ids), deletedAt: IsNull() } });
        if (known !== ids.length) throw new UserInputError('A chosen product is unknown');
    }

    // A gift or bundle names products by id; each must exist and carry the ERP id orders are counted by.
    async assertQuantityMechanic(ctx: RequestContext, input: DiscountGrantInput): Promise<void> {
        const mechanic = input.gift ?? input.bundle;
        if (mechanic) await productErpIds(this.connection, ctx, mechanicProductIds(mechanic));
    }

    // The price a customer pays is derived from the list, so it is never the purchase type, and a final discount takes only a customer list.
    async assertPriceList(ctx: RequestContext, input: DiscountGrantInput): Promise<void> {
        const type = benefitTypeOf(input);
        if (
            type === 'additional-discount' ||
            type === 'markup' ||
            isQuantityBenefit({ benefitType: type })
        )
            return;
        const [list] = await ctxQuery<Array<{ isPurchase: boolean; visibility: string }>>(
            this.connection,
            ctx,
            `SELECT "isPurchase", visibility FROM price_type WHERE code = $1 LIMIT 1`,
            [input.priceTypeCode],
        );
        const usable =
            !!list &&
            !list.isPurchase &&
            (type === 'fixed-price' || list.visibility === 'customer');
        if (!usable) throw new UserInputError('This price list cannot be used for these terms');
    }

    // Null when the percent of the terms already says what the approvers need.
    async approvalPercent(ctx: RequestContext, input: DiscountGrantInput): Promise<number | null> {
        if (benefitTypeOf(input) !== 'fixed-price') return null;
        const prices = await this.scan.listPrices(ctx, {
            priceTypeCode: input.priceTypeCode,
            facetCode: input.facetCode,
            facetValueCode: input.facetValueCode,
            productIds: input.productIds,
            percent: 0,
        });
        if (prices === null)
            throw new UserInputError('Too many positions: narrow the product group');
        return fixedPriceApprovalPercent(input.fixedPrice as number, prices);
    }
}
