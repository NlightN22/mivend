import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    EntityNotFoundError,
    ForbiddenError,
    InternalServerError,
    Logger,
    Order,
    OrderLine,
    OrderService,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { AccessScopeService, CustomPermission } from '@mivend/plugin-access-control';
import { ChecksService, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { ManagerActionSubject } from '@mivend/plugin-checks';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';
import { OrderLineEditService } from '@mivend/plugin-reservation';

import { PRICE_FLOOR_CHECK_CODE } from './price-adjustment-floor.check';
import type { PriceAdjustmentParams, PriceDirection } from './price-adjustment-floor.check';
import { LineDiscountService } from './line-discount.service';
import { loggerCtx } from './types';

export interface PriceAdjustmentResult {
    decision: 'apply-directly';
}

// The price is applied at once; the order-level external approvals (floor, discount above the limit) hold the order.
@Injectable()
export class PriceAdjustmentService {
    constructor(
        private connection: TransactionalConnection,
        private orderService: OrderService,
        private accessScope: AccessScopeService,
        private checks: ChecksService,
        private orderVisibility: OrderVisibilityService,
        private lineDiscounts: LineDiscountService,
        private lineEdit: OrderLineEditService,
        private counterparties: CounterpartyService,
    ) {}

    async requestAdjustment(
        ctx: RequestContext,
        orderId: ID,
        orderLineId: ID,
        requestedPrice: number,
        justification?: string,
    ): Promise<PriceAdjustmentResult> {
        // An order outside the caller's scope answers like a missing one (#263).
        if (!(await this.orderVisibility.visibleIds(ctx, [orderId])).has(String(orderId))) {
            throw new EntityNotFoundError('Order', orderId);
        }
        await this.lineEdit.assertEditableNow(ctx, orderId);
        const orderLine = await this.connection.getRepository(ctx, OrderLine).findOneOrFail({
            where: { id: orderLineId, order: { id: orderId } },
            relations: ['productVariant'],
        });

        const order = await this.connection
            .getRepository(ctx, Order)
            .findOneOrFail({ where: { id: orderId } });
        const buyer = order.customerId
            ? await this.counterparties.getForCustomer(ctx, order.customerId)
            : null;
        const actor = await this.accessScope.getActorIdentity(ctx);
        const discount = (await this.lineDiscounts.forOrderId(ctx, orderId)).find(
            d => d.lineId === String(orderLineId),
        );
        const direction: PriceDirection = !discount
            ? 'unchanged'
            : requestedPrice < discount.effective
              ? 'increases-discount'
              : requestedPrice > discount.effective
                ? 'reduces-discount'
                : 'unchanged';
        const subject: ManagerActionSubject<PriceAdjustmentParams> = {
            ...actor,
            params: {
                variantId: String(orderLine.productVariant.id),
                counterpartyId: buyer ? Number(buyer.id) : null,
                requestedPrice,
                referencePrice: discount?.reference ?? null,
                direction,
            },
        };
        const { findings, strongestConsequence } = await this.checks.evaluate(
            ctx,
            MANAGER_SUBJECT_TYPE,
            subject,
            MANAGER_STAGES.adjustPrice,
        );
        if (strongestConsequence === 'block') {
            throw new ForbiddenError();
        }
        const floorHeld = findings.some(f => f.checkCode === PRICE_FLOOR_CHECK_CODE);
        const allowed = floorHeld
            ? [
                  CustomPermission.AdjustPriceWithinLimit.Permission,
                  CustomPermission.RequestPriceAdjustmentApproval.Permission,
              ]
            : [CustomPermission.AdjustPriceWithinLimit.Permission];
        if (!allowed.some(permission => ctx.userHasPermissions([permission]))) {
            throw new ForbiddenError();
        }
        await this.applyPrice(ctx, orderId, orderLineId, requestedPrice, justification);
        return { decision: 'apply-directly' };
    }

    // Runs inside the staff line edit path: its lock, editability guard, history and on-edit checks.
    private applyPrice(
        ctx: RequestContext,
        orderId: ID,
        orderLineId: ID,
        price: number,
        justification?: string,
    ): Promise<void> {
        return this.lineEdit.edit(ctx, orderId, 'discount', async (txCtx, order) => {
            const line = this.lineEdit.lineOf(order, orderLineId);
            const setterErpId = await this.accessScope.getActorErpId(txCtx);
            const result = await this.orderService.adjustOrderLine(
                txCtx,
                orderId,
                orderLineId,
                line.quantity,
                {
                    manualUnitPrice: price,
                    manualPriceReason: justification ?? null,
                    manualPriceSetterErpId: setterErpId,
                },
            );
            if ('errorCode' in result) {
                throw new InternalServerError(result.message);
            }
            Logger.verbose(
                `Applied manual price ${price} to orderLine ${orderLineId} (order ${orderId})`,
                loggerCtx,
            );
            return `Line ${line.productVariant.sku}: manual price ${price}`;
        });
    }
}
