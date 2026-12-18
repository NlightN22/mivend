import { Injectable, Logger } from '@nestjs/common';
import {
    AdministratorService,
    EventBus,
    Fulfillment,
    HistoryService,
    Order,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { IsNull } from 'typeorm';
import { BranchSettingsService } from '@mivend/plugin-access-control';
import {
    CounterpartyService,
    TradingPoint,
    TradingPointService,
} from '@mivend/plugin-counterparty';
import { ActingContextService } from '@mivend/plugin-session-management';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';
import { getManyBounded } from 'shared';
import { OrderReadyForErpEvent } from './erp-order.events';
import { OrderStatusHistoryService } from './order-status-history.service';
import { OrderStatusReferenceService } from './order-status-reference.service';
import './types';
import type { ErpStatusUpdatePayload, OrderErpStatusInfo } from './types';

@Injectable()
export class ErpOrderService {
    private readonly logger = new Logger(ErpOrderService.name);

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly eventBus: EventBus,
        private readonly tradingPointService: TradingPointService,
        private readonly administratorService: AdministratorService,
        private readonly counterpartyService: CounterpartyService,
        private readonly statusHistory: OrderStatusHistoryService,
        private readonly statusReference: OrderStatusReferenceService,
        private readonly actingContext: ActingContextService,
        private readonly historyService: HistoryService,
        private readonly branchSettingsService: BranchSettingsService,
    ) {}

    // Runs after commit on a stale event.order, so it writes only its own keys (#241); never save() the entity.
    async onOrderPlaced(ctx: RequestContext, order: Order): Promise<void> {
        const initialStatus = (await this.statusReference.dictionary(ctx)).codeWith('initial');
        // One transaction: a crash after the claim cannot leave the first status without its history row.
        // Both placement events call this, so only the run that sets erpStatus from NULL records and publishes.
        const claimed = await this.connection.withTransaction(ctx, async txCtx => {
            const result = await this.connection
                .getRepository(txCtx, Order)
                .update(
                    { id: order.id, customFields: { erpStatus: IsNull() } },
                    { customFields: { erpStatus: initialStatus, erpStatusAt: new Date() } },
                );
            if (!result.affected) return false;
            await this.statusHistory.record(txCtx, order.id, initialStatus);
            return true;
        });
        if (!claimed) return;
        order.customFields.erpStatus = initialStatus;
        this.eventBus.publish(new OrderReadyForErpEvent(ctx, String(order.id), order.code));
    }

    // Runs inside the placement transition (placementDenormalizeProcess) so allocation sees branchId (#258).
    // Writes only the keys it sets; a full save() would overwrite a concurrent writer's key (#241).
    async denormalizePlacement(ctx: RequestContext, order: Order): Promise<void> {
        const changed: Record<string, unknown> = {};

        const admin =
            ctx.activeUserId !== undefined
                ? await this.administratorService.findOneByUserId(ctx, ctx.activeUserId)
                : null;

        // Denormalized at placement time; see docs/access-control.md (branch-scope axis).
        if (order.customerId) {
            const counterparty = await this.counterpartyService.getForCustomer(
                ctx,
                order.customerId,
            );
            if (!order.customFields.counterpartyId && counterparty) {
                changed.counterpartyId = String(counterparty.id);
            }
            const { deliveryPoint, branchPoint } = await this.placementPoints(ctx, order, !!admin);
            if (deliveryPoint) {
                changed.tradingPointId = String(deliveryPoint.id);
                changed.deliveryAddress = deliveryPoint.address || null;
            }
            const branchId = await this.servicingBranchId(ctx, branchPoint, counterparty?.branchId);
            if (branchId) changed.branchId = branchId;
        }

        // Stored once at creation, not derived per request from the first HistoryEntry (pagination).
        // Null for plain storefront checkout; an acting session carries the administrator on the session row.
        const acting = admin ? null : await this.actingContext.get(ctx);
        const placedBy = admin?.id ?? acting?.administratorId;
        if (placedBy !== undefined) changed.placedByAdministratorId = String(placedBy);
        if (acting) await this.recordActingPlacement(ctx, order, acting.administratorId);

        if (Object.keys(changed).length > 0) {
            await this.connection
                .getRepository(ctx, Order)
                .update(order.id, { customFields: changed });
        }
        Object.assign(order.customFields, changed);
    }

    // The branch the order is, or on placement would be, served by.
    async servicingBranchOf(ctx: RequestContext, order: Order): Promise<string | null> {
        const stored = order.customFields?.branchId;
        if (stored) return stored;
        const chosen = order.customFields?.tradingPointId;
        const point = chosen
            ? await this.tradingPointService.findById(ctx, chosen)
            : order.customerId
              ? await this.tradingPointService.getPreferredForCustomer(ctx, order.customerId)
              : null;
        const counterparty = order.customerId
            ? await this.counterpartyService.getForCustomer(ctx, order.customerId)
            : null;
        return this.servicingBranchId(ctx, point, counterparty?.branchId);
    }

    // Null means the order cannot be routed to any branch and must not enter placement.
    async findUnroutableReason(ctx: RequestContext, order: Order): Promise<string | null> {
        if (!order.customerId) return null;
        const admin =
            ctx.activeUserId !== undefined
                ? await this.administratorService.findOneByUserId(ctx, ctx.activeUserId)
                : null;
        const counterparty = await this.counterpartyService.getForCustomer(ctx, order.customerId);
        const { branchPoint } = await this.placementPoints(ctx, order, !!admin);
        const branchId = await this.servicingBranchId(ctx, branchPoint, counterparty?.branchId);
        return branchId ? null : 'No servicing branch can be resolved for this order';
    }

    // Staff pick the point explicitly (setDraftOrderTradingPoint); none chosen means self-pickup,
    // so the customer's preferred point must not leak into tradingPointId/deliveryAddress.
    private async placementPoints(
        ctx: RequestContext,
        order: Order,
        isStaff: boolean,
    ): Promise<{ deliveryPoint: TradingPoint | null; branchPoint: TradingPoint | null }> {
        const chosenPointId = isStaff ? await this.staffChosenPointId(ctx, order) : null;
        const chosen = chosenPointId
            ? await this.tradingPointService.findById(ctx, chosenPointId)
            : null;
        const preferred = await this.tradingPointService.getPreferredForCustomer(
            ctx,
            order.customerId!,
        );
        const deliveryPoint = isStaff ? chosen : preferred;
        return { deliveryPoint, branchPoint: deliveryPoint ?? preferred };
    }

    // Point's branch, else the counterparty's, else the global default (the point path already ends there).
    private async servicingBranchId(
        ctx: RequestContext,
        branchPoint: Awaited<ReturnType<TradingPointService['getPreferredForCustomer']>>,
        counterpartyBranchId: string | null | undefined,
    ): Promise<string | null> {
        if (branchPoint) {
            return this.tradingPointService.resolveServicingBranchId(ctx, branchPoint);
        }
        return (
            counterpartyBranchId ?? (await this.branchSettingsService.getGlobalDefaultBranchId(ctx))
        );
    }

    private async recordActingPlacement(
        ctx: RequestContext,
        order: Order,
        administratorId: string,
    ): Promise<void> {
        await this.historyService.createHistoryEntryForOrder(
            {
                ctx,
                orderId: order.id,
                type: HistoryEntryType.ORDER_NOTE,
                data: { note: `Placed by administrator ${administratorId} in an acting session` },
            },
            false,
        );
    }

    // Re-read: the placement event carries a snapshot that may predate the staff choice (docs/concurrency.md (d)).
    private async staffChosenPointId(ctx: RequestContext, order: Order): Promise<string | null> {
        const fresh = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: order.id }, loadEagerRelations: false });
        return fresh?.customFields?.tradingPointId ?? null;
    }

    // Kept server-side so orders can be sorted and filtered without computing it per request.
    // A Fulfillment can cover multiple orders, so every one of them is updated.
    async onFulfillmentStateChanged(ctx: RequestContext, fulfillment: Fulfillment): Promise<void> {
        const full = await this.connection
            .getRepository(ctx, Fulfillment)
            .findOne({ where: { id: fulfillment.id }, relations: ['orders'] });
        if (!full) return;

        for (const orderRef of full.orders) {
            const orderFulfillments = await getManyBounded(
                this.connection
                    .getRepository(ctx, Fulfillment)
                    .createQueryBuilder('fulfillment')
                    .innerJoin('fulfillment.orders', 'o')
                    .where('o.id = :orderId', { orderId: orderRef.id })
                    .orderBy('fulfillment.createdAt', 'ASC'),
            );
            const latestState = orderFulfillments[orderFulfillments.length - 1]?.state ?? null;

            const order = await this.connection.getRepository(ctx, Order).findOne({
                where: { id: orderRef.id },
            });
            if (!order) continue;

            // Plain SQL UPDATE of only the changed key, not save() of a full snapshot — see
            // updateStatus()'s identical comment (#209).
            await this.connection.getRepository(ctx, Order).update(order.id, {
                customFields: { latestFulfillmentState: latestState },
            });
        }
    }

    async updateStatus(ctx: RequestContext, payload: ErpStatusUpdatePayload): Promise<void> {
        const repo = this.connection.getRepository(ctx, Order);
        const order = await repo.findOne({ where: { code: payload.orderCode } });

        if (!order) {
            this.logger.warn(`updateStatus: order not found for code=${payload.orderCode}`);
            return;
        }
        if (!(await this.statusReference.dictionary(ctx)).get(payload.status)) {
            this.logger.warn(`updateStatus: unknown status ${payload.status}, ${order.code} kept`);
            return;
        }

        // Plain SQL UPDATE of only the changed keys, not save() of a full snapshot — save()
        // would also recompute calculated fields that require lines/surcharges joined (#209).
        await repo.update(order.id, {
            customFields: {
                erpStatus: payload.status,
                erpStatusAt: new Date(),
                ...(payload.erpOrderId ? { erpOrderId: payload.erpOrderId } : {}),
            },
        });
        await this.statusHistory.record(ctx, order.id, payload.status);
        this.logger.log(`Order ${order.code} status → ${payload.status}`);
    }

    // Lets the ERP re-query current status on demand (e.g. after a missed
    // callback, or for reconciliation) — complements updateStatus's push path.
    async getStatus(ctx: RequestContext, orderCode: string): Promise<OrderErpStatusInfo | null> {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { code: orderCode } });
        if (!order) return null;

        return {
            orderCode: order.code,
            status: (order.customFields.erpStatus ?? null) as string | null,
            erpOrderId: order.customFields.erpOrderId ?? null,
            updatedAt: order.customFields.erpStatusAt ?? null,
        };
    }
}
