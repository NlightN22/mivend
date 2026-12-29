import { OnApplicationBootstrap } from '@nestjs/common';
import {
    EventBus,
    OrderPlacedEvent,
    OrderStateTransitionEvent,
    PluginCommonModule,
    RequestContextService,
    RuntimeVendureConfig,
    Type,
    VendurePlugin,
} from '@vendure/core';
import gql from 'graphql-tag';
import { subscribeAndLog } from 'shared';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { ErpOrderPlugin, ErpOrderStatusEvent } from '@mivend/plugin-erp-order';
import { MoqPlugin } from '@mivend/plugin-moq';
import { NotificationPlugin, registerNotificationTypes } from '@mivend/plugin-notification';

import { ErpOrderReserve } from './entities/erp-order-reserve.entity';
import { OrderCheckFailure } from './entities/order-check-failure.entity';
import { Reservation } from './entities/reservation.entity';
import { ReservationTermRequest } from './entities/reservation-term-request.entity';
import { ReservationTermApplyService } from './term/reservation-term-apply.service';
import { ReservationTermRequestPort } from './term/reservation-term-request.port';
import { ReservationTermResolver } from './term/reservation-term.resolver';
import { adminReservationTermSchema } from './term/reservation-term.schema';
import { reservationTermProviders } from './term/reservation-term.providers';
import { ReservationReconciliationIssue } from './entities/reservation-reconciliation-issue.entity';
import { OrderCheckStaleService } from './order-check-stale.service';
import { OrderCheckSubjectLoader } from './order-check-subject-loader.service';
import { OrderCheckSubjectRegistrar } from './order-check-subject.registrar';
import { OrderBuyerCounterpartyRegistrar } from './order-buyer-counterparty.registrar';
import { OrderExportDataRegistrar } from './order-export-data.registrar';
import { ReserveRefusedResolverListener } from './reserve-refused-resolver.listener';
import { OrderOverpaidBackfillService } from './order-overpaid-backfill.service';
import { OrderOverpaidRegistrar } from './order-overpaid.registrar';
import { OrderWarehouseStockRegistrar } from './order-warehouse-stock.registrar';
import { orderCheckFlagProcess } from './order-check-flag.process';
import { OrderChecksListener } from './order-checks.listener';
import { OrderChecksResolver } from './order-checks.resolver';
import { adminOrderChecksSchema } from './order-checks.schema';
import { OrderChecksService } from './order-checks.service';
import { OrderRecomputeHookRegistry } from './order-recompute-hook.registry';
import { OrderContractService } from './order-contract.service';
import { OrderReadService } from './order-read.service';
import { addReservationCustomFields } from './reservation-custom-fields';
import { adminApiSchema } from './reservation.schema';
import { ReservationSettings } from './reservation-settings';
import { ReservationAccessService } from './reservation-access.service';
import { ReservationAvailabilityService } from './reservation-availability.service';
import { SecuredStockService } from './secured-stock.service';
import { ShortReservationRepricer } from './short-reservation-repricer';
import { orderRepricedHistorySchema } from './order-repriced.schema';
import { ProductVariantStockResolver } from './product-variant-stock.resolver';
import { AllowOrderOverStockService } from './over-stock/allow-order-over-stock.service';
import { OrderLineShortOfStockResolver } from './over-stock/order-line-short-of-stock.resolver';
import { WarehouseStockCartInterceptor } from './over-stock/warehouse-stock-cart.interceptor';
import { StockLevelService } from './stock-level.service';
import { OrderCancelResultService } from './order-cancel-result.service';
import { OrderErpStatusService } from './order-erp-status.service';
import { OrderCancellationPortRegistry } from './order-cancellation.port';
import { OrderPrepaidPortRegistry } from './order-prepaid.port';
import { OrderCancellationService } from './order-cancellation.service';
import { OrderCancelEntryService } from './order-cancel-entry.service';
import { adminCancelOrderSchema, shopCancelOrderSchema } from './order-cancel.schema';
import {
    AdminCancelOrderResolver,
    OrderCancelResultResolver,
    ShopCancelOrderResolver,
} from './order-cancel.resolver';
import { OrderCancellableResolver } from './order-cancellable.resolver';
import { adminOrderWaitTermsSchema } from './order-wait-terms.schema';
import { OrderWaitTermsResolver } from './order-wait-terms.resolver';
import { OrderWaitTermsService } from './order-wait-terms.service';
import { HeldOrderWarningService } from './held-order-warning.service';
import { ReservationErpSyncService } from './reservation-erp-sync.service';
import { ReservationExpiryService } from './reservation-expiry.service';
import { HeldOrderExpiryService } from './held-order-expiry.service';
import { RejectedOrderReleaseService } from './rejected-order-release.service';
import { createReservationExpiryTask } from './reservation-expiry.scheduled-task';
import { createOrderCheckFailurePruneTask } from './order-check-failure-prune.scheduled-task';
import { ErpOrderReserveService } from './erp-order-reserve.service';
import { OrderLineReservationResolver, ReservationViewResolver } from './reservation-view.resolver';
import { adminReservationViewSchema, shopReservationViewSchema } from './reservation-view.schema';
import { OrderLineShortfall } from './entities/order-line-shortfall.entity';
import { OrderLineAvailabilityPortRegistry } from './order-line-availability.port';
import { OrderDeliveryEditResolver } from './order-delivery-edit.resolver';
import { adminOrderDeliveryEditSchema } from './order-delivery-edit.schema';
import { OrderDeliveryEditService } from './order-delivery-edit.service';
import { OrderLineAddService } from './order-line-add.service';
import { OrderLineQuoteService } from './order-line-quote.service';
import { StaffLineAddChecks } from './staff-line-add.checks';
import { StaffLineAddGate } from './staff-line-add.gate';
import { OrderLineEditGuard } from './order-line-edit.guard';
import { ReservationDaysCeilingService } from './reservation-days-ceiling.service';
import { OrderLineStockSyncService } from './order-line-stock-sync.service';
import { orderCancelReleaseProcess } from './order-cancel-release.process';
import { AdminVendureCancelOrderResolver } from './order-cancel-serial.resolver';
import { OrderCancelSerialService } from './order-cancel-serial.service';
import { OrderLinesEditPortRegistry } from './order-line-edit.port';
import { OrderLineEditResolver } from './order-line-edit.resolver';
import { adminOrderLineEditSchema } from './order-line-edit.schema';
import { OrderLineEditService } from './order-line-edit.service';
import { OrderLineShortfallService } from './order-line-shortfall.service';
import { ReservationViewService } from './reservation-view.service';
import { ReservationFailureService } from './reservation-failure.service';
import { ReservationPaymentService } from './reservation-payment.service';
import { ReservationReconciliationIssueService } from './reservation-reconciliation-issue.service';
import { ReservationResolver } from './reservation.resolver';
import { ReservationService } from './reservation.service';
import { SoftReservationService } from './soft-reservation.service';
import { ReservationWriteOffSyncService } from './reservation-write-off-sync.service';
import { ReservationOrderStateSyncService } from './reservation-order-state-sync.service';
import { RESERVATION_PLUGIN_OPTIONS, loggerCtx } from './types';
import type { ReservationPluginOptions } from './types';
import { RESERVATION_NOTIFICATION_TYPES } from './notification-types';
import { ReservationReminder } from './entities/reservation-reminder.entity';
import { reservationReminderProviders } from './reminders/reservation-reminder.providers';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        ChecksPlugin,
        CounterpartyPlugin,
        ErpOrderPlugin,
        MoqPlugin,
        NotificationPlugin,
    ],
    entities: [
        Reservation,
        ReservationTermRequest,
        ReservationReminder,
        ReservationReconciliationIssue,
        ErpOrderReserve,
        OrderCheckFailure,
        OrderLineShortfall,
    ],
    providers: [
        registerNotificationTypes(Object.values(RESERVATION_NOTIFICATION_TYPES)),
        OrderContractService,
        OrderReadService,
        OrderWaitTermsService,
        HeldOrderWarningService,
        ReservationAccessService,
        OrderLineEditService,
        OrderLineAddService,
        OrderLineQuoteService,
        StaffLineAddChecks,
        StaffLineAddGate,
        OrderDeliveryEditService,
        OrderLineShortfallService,
        OrderLinesEditPortRegistry,
        OrderLineStockSyncService,
        OrderLineEditGuard,
        ReservationDaysCeilingService,
        ...reservationTermProviders,
        ...reservationReminderProviders,
        OrderLineAvailabilityPortRegistry,
        OrderCheckSubjectLoader,
        OrderCheckSubjectRegistrar,
        OrderExportDataRegistrar,
        OrderBuyerCounterpartyRegistrar,
        OrderOverpaidRegistrar,
        OrderOverpaidBackfillService,
        ReserveRefusedResolverListener,
        OrderWarehouseStockRegistrar,
        OrderChecksService,
        OrderRecomputeHookRegistry,
        OrderCheckStaleService,
        OrderChecksListener,
        ReservationService,
        SoftReservationService,
        ReservationFailureService,
        ReservationPaymentService,
        ReservationErpSyncService,
        ReservationReconciliationIssueService,
        ReservationWriteOffSyncService,
        ReservationOrderStateSyncService,
        ReservationExpiryService,
        HeldOrderExpiryService,
        RejectedOrderReleaseService,
        OrderCancellationPortRegistry,
        OrderPrepaidPortRegistry,
        OrderCancellationService,
        OrderCancelEntryService,
        OrderCancelResultService,
        OrderCancelSerialService,
        OrderErpStatusService,
        ReservationAvailabilityService,
        SecuredStockService,
        ShortReservationRepricer,
        StockLevelService,
        AllowOrderOverStockService,
        ErpOrderReserveService,
        ReservationViewService,
        ReservationSettings,
        {
            provide: RESERVATION_PLUGIN_OPTIONS,
            useFactory: (): ReservationPluginOptions => ReservationPlugin.options,
        },
    ],
    exports: [
        ShortReservationRepricer,
        OrderWarehouseStockRegistrar,
        ReservationService,
        SoftReservationService,
        ReservationAvailabilityService,
        SecuredStockService,
        OrderCheckSubjectLoader,
        OrderLineAvailabilityPortRegistry,
        OrderLinesEditPortRegistry,
        OrderLineEditService,
        OrderChecksService,
        OrderRecomputeHookRegistry,
        OrderCheckStaleService,
        ReservationWriteOffSyncService,
        ReservationOrderStateSyncService,
        StockLevelService,
        OrderCancellationPortRegistry,
        OrderPrepaidPortRegistry,
        OrderCancellationService,
        OrderCancelResultService,
        ReservationSettings,
        ReservationFailureService,
        ReservationTermRequestPort,
        ReservationTermApplyService,
    ],
    shopApiExtensions: {
        schema: gql`
            ${shopCancelOrderSchema}
            ${shopReservationViewSchema}
            ${orderRepricedHistorySchema}
            extend type OrderLine {
                "More is ordered than the warehouses can give now."
                shortOfStock: Boolean!
            }
        `,
        resolvers: [
            OrderLineReservationResolver,
            ProductVariantStockResolver,
            OrderLineShortOfStockResolver,
            ShopCancelOrderResolver,
            OrderCancelResultResolver,
            OrderCancellableResolver,
        ],
    },
    adminApiExtensions: {
        schema: gql`
            ${adminApiSchema}
            ${adminReservationTermSchema}
            ${adminCancelOrderSchema}
            ${adminReservationViewSchema}
            ${orderRepricedHistorySchema}
            ${adminOrderChecksSchema}
            ${adminOrderLineEditSchema}
            ${adminOrderDeliveryEditSchema}
            ${adminOrderWaitTermsSchema}
        `,
        resolvers: [
            ReservationResolver,
            ReservationTermResolver,
            OrderChecksResolver,
            OrderLineEditResolver,
            OrderDeliveryEditResolver,
            ReservationViewResolver,
            AdminCancelOrderResolver,
            AdminVendureCancelOrderResolver,
            OrderCancelResultResolver,
            OrderCancellableResolver,
            OrderWaitTermsResolver,
        ],
    },
    configuration: (config: RuntimeVendureConfig) => {
        addReservationCustomFields(config);
        config.orderOptions.process = [
            ...(config.orderOptions.process ?? []),
            orderCheckFlagProcess,
            orderCancelReleaseProcess,
        ];
        config.orderOptions.orderInterceptors = [
            ...(config.orderOptions.orderInterceptors ?? []),
            new WarehouseStockCartInterceptor(),
        ];
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createReservationExpiryTask(ReservationPlugin.options),
            createOrderCheckFailurePruneTask(),
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class ReservationPlugin implements OnApplicationBootstrap {
    static options: ReservationPluginOptions;

    static init(options: ReservationPluginOptions): Type<ReservationPlugin> {
        this.options = options;
        return ReservationPlugin;
    }

    constructor(
        private eventBus: EventBus,
        private paymentService: ReservationPaymentService,
        private erpSyncService: ReservationErpSyncService,
        private requestContextService: RequestContextService,
    ) {}

    onApplicationBootstrap(): void {
        // Subscribers use subscribeAndLog (never a bare subscribe) and a fresh RequestContext, not
        // event.ctx: docs/order-flow.md "Event subscribers and the stale order save".
        subscribeAndLog(
            this.eventBus,
            OrderPlacedEvent,
            async event => {
                const ctx = await this.requestContextService.create({ apiType: 'admin' });
                await this.paymentService.handleOrderPlaced(ctx, event.order);
            },
            loggerCtx,
        );

        // Order became paid: first Authorized/Settled out of ArrangingPayment, or any later PaymentSettled.
        subscribeAndLog(
            this.eventBus,
            OrderStateTransitionEvent,
            async event => {
                const firstPayment =
                    event.fromState === 'ArrangingPayment' &&
                    (event.toState === 'PaymentAuthorized' || event.toState === 'PaymentSettled');
                if (!firstPayment && event.toState !== 'PaymentSettled') {
                    return;
                }
                const ctx = await this.requestContextService.create({ apiType: 'admin' });
                await this.paymentService.handlePaymentStateReached(ctx, event.order);
            },
            loggerCtx,
        );

        // The ERP's own order-status callback is authoritative — see docs/order-flow.md "ERP
        // integration" and this project's explicit decision that the ERP wins in conflicts.
        subscribeAndLog(
            this.eventBus,
            ErpOrderStatusEvent,
            event =>
                this.erpSyncService.handleErpOrderStatus(event.ctx, event.orderCode, event.status),
            loggerCtx,
        );
    }
}
