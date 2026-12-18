import { Injectable, Logger } from '@nestjs/common';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { OrderFloorFactsService } from '@mivend/plugin-price-entry';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';
import type { ApprovalReasonCode } from 'shared';

import { lineAppliedDiscounts } from './floor-breakdown';
import { floorDiscountPercent } from './floor-request-body';
import type { ApprovalState } from './approval-state';
import { FLOOR_NO_MANAGER_CODE, planFloorRequest } from './floor-facts';
import type { FloorFacts } from './floor-facts';
import { loggerCtx } from './types';

export type FloorLoad =
    | { outcome: 'none'; reason: string }
    | {
          outcome: 'decision';
          orderId: number;
          approvalState: ApprovalState;
          approvalReason: string | null;
          code: ApprovalReasonCode;
      }
    | {
          outcome: 'request';
          orderId: number;
          orderUuid: string;
          approvalState: ApprovalState;
          approvalReason: string | null;
          facts: FloorFacts;
      };

interface OrderRow {
    id: number;
    code: string;
    state: string;
    currencyCode: string;
    customerId: number | null;
    uuid: string | null;
    approvalState: ApprovalState;
    approvalReason: string | null;
}

interface ProductRow {
    variantId: string;
    externalId: string | null;
    name: string | null;
    manufacturerName: string | null;
}

@Injectable()
export class FloorFactsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly floorFacts: OrderFloorFactsService,
    ) {}

    async load(ctx: RequestContext, orderId: number | string): Promise<FloorLoad> {
        const [order] = await ctxQuery<OrderRow[]>(
            this.connection,
            ctx,
            `SELECT o.id, o.code, o.state, o."currencyCode", o."customerId", o."customFieldsUuid" AS uuid,
                    o."customFieldsApprovalstate" AS "approvalState", o."customFieldsApprovalreason" AS "approvalReason"
               FROM "order" o WHERE o.id = $1`,
            [orderId],
        );
        if (!order || order.state === 'Cancelled') {
            return { outcome: 'none', reason: 'order is not eligible' };
        }
        const lines = await this.floorFacts.forOrder(ctx, order.id);
        const products = await this.productsFor(
            ctx,
            lines.map(l => l.productVariantId),
        );
        const withProduct = lines.map(l => ({
            ...l,
            productId: products.get(l.productVariantId)?.externalId ?? null,
            productName: products.get(l.productVariantId)?.name ?? l.sku,
            translatedName: products.get(l.productVariantId)?.name ?? null,
            manufacturerName: products.get(l.productVariantId)?.manufacturerName ?? null,
        }));
        const winners = await this.winnersFor(ctx, order.id);
        const plan = planFloorRequest(withProduct);
        if (plan.kind === 'none') return { outcome: 'none', reason: 'no line below the floor' };
        const hold = (code: ApprovalReasonCode): FloorLoad => ({
            outcome: 'decision',
            orderId: order.id,
            approvalState: order.approvalState,
            approvalReason: order.approvalReason,
            code,
        });
        const counterparty = order.customerId
            ? await this.counterparties.getForCustomer(ctx, order.customerId)
            : null;
        if (!order.uuid || !counterparty?.managerErpId) {
            Logger.warn(
                `Order ${order.code} needs a floor approval but it cannot be requested (no customer, counterparty or assigned manager): held`,
                loggerCtx,
            );
            return hold(FLOOR_NO_MANAGER_CODE);
        }
        if (plan.kind === 'manager-decision') return hold(plan.code);
        return {
            outcome: 'request',
            orderId: order.id,
            orderUuid: order.uuid,
            approvalState: order.approvalState,
            approvalReason: order.approvalReason,
            facts: {
                orderUuid: order.uuid,
                orderCode: order.code,
                currency: order.currencyCode,
                counterpartyId: Number(counterparty.id),
                counterpartyErpId: counterparty.erpId,
                counterpartyName: counterparty.legalName || counterparty.shortName,
                managerErpId: counterparty.managerErpId,
                lines: plan.lines.map(l => ({
                    productId: l.productId ?? '',
                    productName: l.productName,
                    quantity: l.quantity,
                    unitPrice: l.unitPrice,
                    referencePrice: l.referencePrice,
                    floorPrice: l.floorPrice,
                    purchasePrice: l.purchasePrice,
                    rebateReserve: l.rebateReserve,
                    rebateRefs: l.rebateRefs,
                    manufacturerName: l.manufacturerName,
                    translatedName: l.translatedName,
                    appliedDiscounts: lineAppliedDiscounts(
                        l.manual ? floorDiscountPercent(l.referencePrice, l.unitPrice) : null,
                        winners.get(l.lineId) ?? [],
                    ),
                })),
            },
        };
    }

    // The newest confirmation set of the order holds the winner of every line.
    private async winnersFor(
        ctx: RequestContext,
        orderId: number,
    ): Promise<Map<string, Array<{ kind: string; percent: number | null }>>> {
        const rows = await ctxQueryBounded<{
            lineId: string;
            kind: string;
            percent: number | null;
        }>(
            this.connection,
            ctx,
            `SELECT t."orderLineId"::text AS "lineId", t.kind, t.percent
               FROM price_decision_trace t
              WHERE t."orderId" = $1
                AND t."confirmationNo" = (SELECT max("confirmationNo") FROM price_decision_trace WHERE "orderId" = $1)`,
            [orderId],
        );
        return new Map(rows.map(r => [r.lineId, [{ kind: r.kind, percent: r.percent }]]));
    }

    private async productsFor(
        ctx: RequestContext,
        variantIds: string[],
    ): Promise<Map<string, ProductRow>> {
        if (variantIds.length === 0) return new Map();
        const rows = await ctxQueryBounded<ProductRow>(
            this.connection,
            ctx,
            `SELECT pv.id::text AS "variantId", p."customFieldsExternalid" AS "externalId",
                    (SELECT pt.name FROM product_translation pt WHERE pt."baseId" = p.id
                      ORDER BY (pt."languageCode" = $2) DESC, pt.id LIMIT 1) AS name,
                    m.name AS "manufacturerName"
               FROM product_variant pv INNER JOIN product p ON p.id = pv."productId"
               LEFT JOIN manufacturer m ON m.id = p."customFieldsManufacturerid"
              WHERE pv.id = ANY($1::int[])`,
            [variantIds, ctx.languageCode],
        );
        return new Map(rows.map(r => [r.variantId, r]));
    }
}
