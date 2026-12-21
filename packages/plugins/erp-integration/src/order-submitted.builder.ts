import { OrderStatusReferenceService } from '@mivend/plugin-erp-order';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Order, OrderLine, RequestContext, TransactionalConnection } from '@vendure/core';
import type { ID } from '@vendure/common/lib/shared-types';
import { PackagingPolicyService, wholePacks } from '@mivend/plugin-moq';
import { OrderLineIdentityService } from '@mivend/plugin-order-identity';
import {
    ContractService,
    CounterpartyService,
    TradingPointService,
} from '@mivend/plugin-counterparty';
import { ctxQuery, hasFreightShippingLine } from 'shared';
import { CustomerPricingService } from '@mivend/plugin-customer-pricing';
import { APPROVAL_SKIP_REASON, approvalBlocksExport } from './order-checks/approval-send-hold';
import { approvalSkipReason } from './order-checks/send-skip-reason';
import { HELD_SKIP_REASON, OrderSendHoldService } from './order-checks/order-send-hold.service';
import { OrderReservationSource } from './order-reservation-source';
import { outboundSend, outboundSkip, OutboundGateway } from './outbound-gateway';
import type { OutboundBuildResult } from './outbound-gateway';
import type { OrderSubmittedLine, OrderSubmittedPayload } from './schemas/order-submitted.schema';

// Final line prices as the order holds them; the amount is the authority, the unit price is its quotient.
export function linePrices(
    line: OrderLine,
    sentQuantity: number,
): Pick<
    OrderSubmittedLine,
    | 'unitPriceWithTax'
    | 'lineAmountWithTax'
    | 'taxRatePercent'
    | 'lineTaxAmount'
    | 'lineDiscountAmountWithTax'
> {
    const amount = line.proratedLinePriceWithTax;
    return {
        lineAmountWithTax: amount,
        unitPriceWithTax: Math.round(amount / sentQuantity),
        taxRatePercent: line.taxRate,
        lineTaxAmount: amount - line.proratedLinePrice,
        lineDiscountAmountWithTax: Math.max(0, line.linePriceWithTax - amount),
    };
}

export const COURIER_WITHOUT_POINT_SKIP_REASON = 'courier delivery without a trading point';

// Builds the single order.confirmed payload for one order, or a skip with the reason. Sent whole
// or not at all: a partial order cannot be completed in the ERP later, a skipped one can be rebuilt.
@Injectable()
export class OrderSubmittedBuilder {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterpartyService: CounterpartyService,
        private readonly contractService: ContractService,
        private readonly customerPricingService: CustomerPricingService,
        private readonly reservationSource: OrderReservationSource,
        private readonly outboundGateway: OutboundGateway,
        private readonly packagingPolicyService: PackagingPolicyService,
        private readonly orderLineIdentityService: OrderLineIdentityService,
        private readonly statuses: OrderStatusReferenceService,
        private readonly tradingPointService: TradingPointService,
        private readonly sendHold: OrderSendHoldService,
    ) {}

    async build(ctx: RequestContext, orderId: ID, orderCode: string): Promise<OutboundBuildResult> {
        const order = await this.connection.getRepository(ctx, Order).findOne({
            where: { id: orderId },
            relations: [
                'lines',
                'lines.productVariant',
                'shippingLines',
                'shippingLines.shippingMethod',
            ],
        });
        if (!order) return outboundSkip(`order ${String(orderId)} not found`);
        if (order.state === 'Cancelled')
            return outboundSkip(`order ${String(orderId)} is cancelled`);
        if (!order.customerId) return outboundSkip('order has no customer');
        if (order.lines.length === 0) return outboundSkip('order has no lines');
        const orderUuid = order.customFields?.uuid;
        if (!orderUuid) return outboundSkip(`order ${String(orderId)} has no uuid`);

        const approvalState = (order.customFields as { approvalState?: string } | undefined)
            ?.approvalState;
        if (approvalBlocksExport(approvalState)) return outboundSkip(APPROVAL_SKIP_REASON);
        const holds = await this.sendHold.holds(ctx, String(orderId));
        const approvalReason = approvalSkipReason(holds.codes);
        if (approvalReason) return outboundSkip(approvalReason);

        const alreadySubmitted = await this.wasAlreadySubmitted(ctx, orderId, order);
        if (alreadySubmitted) {
            return outboundSkip(`order ${orderUuid} already submitted`);
        }

        // A hold finding wins over the free-text skips below, which stay as a fail-closed backstop.
        if (holds.failed || holds.codes.size > 0) {
            return outboundSkip(HELD_SKIP_REASON);
        }

        const counterparty = await this.counterpartyService.getForCustomer(ctx, order.customerId);
        if (!counterparty) {
            return outboundSkip(`no Counterparty for customer ${String(order.customerId)}`);
        }

        const contract = await this.contractService.resolveOrderContract(
            ctx,
            counterparty,
            order.customFields?.selectedContractId,
        );
        if (!contract) {
            return outboundSkip(`no active contract for counterparty ${counterparty.erpId}`);
        }

        const priceType = await this.customerPricingService.getCustomerPriceType(
            ctx,
            order.customerId,
        );
        const priceTypeId = priceType?.externalId ?? null;
        const { warehouseId, reserveUntil } = await this.reservationSource.load(ctx, order);
        if (!warehouseId) return outboundSkip('order has no warehouse for the ERP');
        const productExternalIdByProductId = await this.loadProductExternalIds(
            ctx,
            order.lines.map(line => line.productVariant?.productId),
        );

        const lineUuidById = await this.orderLineIdentityService.uuidsByLineId(
            ctx,
            order.lines.map(line => line.id),
        );

        const packagesOnly = await this.packagingPolicyService.isPackagesOnly(
            ctx,
            order.customerId,
            order.customFields?.branchId ?? null,
        );

        const unbuildable: string[] = [];
        const lines: OrderSubmittedLine[] = [];
        for (const line of order.lines) {
            const productId = line.productVariant?.productId
                ? productExternalIdByProductId.get(String(line.productVariant.productId))
                : undefined;
            const lineUuid = lineUuidById.get(String(line.id));
            if (!productId || !lineUuid) {
                unbuildable.push(
                    `line ${String(line.id)} (productId=${String(productId)}, ` +
                        `lineUuid=${String(lineUuid)})`,
                );
                continue;
            }
            const unitId = line.productVariant?.customFields?.defaultSalesUnitId;
            const ratio = line.productVariant?.customFields?.unitRatioToBase;
            // A quantity that is not whole packs (flag switched on after the line was added) goes by base unit.
            const packs =
                packagesOnly && !!unitId && !!ratio && ratio > 0 && ratio !== 1
                    ? wholePacks(line.quantity, ratio)
                    : null;
            lines.push({
                productId,
                quantity: packs ?? line.quantity,
                ...(packs !== null && unitId ? { unitId } : {}),
                priceTypeId,
                lineUuid,
                ...linePrices(line, packs ?? line.quantity),
            });
        }
        if (unbuildable.length > 0) {
            return outboundSkip(`cannot build order lines: ${unbuildable.join('; ')}`);
        }

        const delivery = await this.resolveDelivery(ctx, order);
        if ('skipReason' in delivery) return outboundSkip(delivery.skipReason);
        const payload: OrderSubmittedPayload = {
            eventId: randomUUID(),
            orderId: String(orderId),
            orderCode,
            orderUuid,
            orderNumber: orderCode,
            organizationId: contract.organizationId,
            contractId: contract.erpId,
            customerId: counterparty.erpId,
            warehouseId,
            ...delivery,
            lines,
            submittedAt: new Date().toISOString(),
            totalWithTax: order.totalWithTax,
            shippingWithTax: order.shippingWithTax,
            currencyCode: order.currencyCode,
            type: 'confirmed',
            reserveUntil: reserveUntil.toISOString(),
        };
        return outboundSend([
            { eventId: payload.eventId, payload: payload as unknown as Record<string, unknown> },
        ]);
    }

    // Only pointOfSaleId makes it a delivery. A courier order without a point with an ERP id is never
    // sent as pickup: it is skipped and rebuilt once the point is set or confirmed.
    private async resolveDelivery(
        ctx: RequestContext,
        order: Order,
    ): Promise<
        Pick<OrderSubmittedPayload, 'pointOfSaleId' | 'deliveryAddress'> | { skipReason: string }
    > {
        const isDelivery = hasFreightShippingLine(order.shippingLines ?? []);
        if (!isDelivery) return {};
        const tradingPointId = order.customFields?.tradingPointId;
        const point = tradingPointId
            ? await this.tradingPointService.findById(ctx, tradingPointId)
            : null;
        if (!point) return { skipReason: COURIER_WITHOUT_POINT_SKIP_REASON };
        if (point.customerOwned || !point.isActive || point.customerStatus !== 'active') {
            return { skipReason: COURIER_WITHOUT_POINT_SKIP_REASON };
        }
        return {
            pointOfSaleId: point.erpId,
            ...(order.customFields?.deliveryAddress
                ? { deliveryAddress: order.customFields.deliveryAddress }
                : {}),
        };
    }

    // One external effect per order unless the ERP rejected the previous submission; see
    // docs/identifiers.md "Implementation status" (issue #199 guard).
    private async wasAlreadySubmitted(
        ctx: RequestContext,
        orderId: ID,
        order: Order,
    ): Promise<boolean> {
        const dictionary = await this.statuses.dictionary(ctx);
        if (dictionary.has(order.customFields?.erpStatus, 'rejected')) return false;
        return this.outboundGateway.hasActiveEntry(ctx, 'order.confirmed', String(orderId));
    }

    // Product.customFields.externalId is not visible on the typed entity from this plugin's TS
    // project, so it is read via the raw column like every other handler in this plugin.
    private async loadProductExternalIds(
        ctx: RequestContext,
        productIds: Array<ID | null | undefined>,
    ): Promise<Map<string, string>> {
        const ids = [...new Set(productIds.filter((id): id is ID => id != null))];
        const result = new Map<string, string>();
        if (ids.length === 0) return result;

        const rows = await ctxQuery<Array<{ id: string; externalId: string | null }>>(
            this.connection,
            ctx,
            `SELECT p.id, p."customFieldsExternalid" AS "externalId" FROM product p WHERE p.id = ANY($1::int[])`,
            [ids],
        );
        for (const row of rows) {
            if (row.externalId) result.set(String(row.id), row.externalId);
        }
        return result;
    }
}
