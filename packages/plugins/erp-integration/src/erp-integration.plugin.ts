import { PluginCommonModule, RuntimeVendureConfig, Type, VendurePlugin } from '@vendure/core';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { CustomerPricingPlugin } from '@mivend/plugin-customer-pricing';
import { ExternalApprovalsPlugin } from '@mivend/plugin-external-approvals';
import { PriceEntryPlugin } from '@mivend/plugin-price-entry';
import { RetroBonusPlugin } from '@mivend/plugin-retro-bonus';
import { SettlementPlugin } from '@mivend/plugin-settlement';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { DocumentsPlugin } from '@mivend/plugin-documents';
import { NotificationPlugin, registerNotificationTypes } from '@mivend/plugin-notification';
import { AcquiringPlugin } from '@mivend/plugin-acquiring';
import { OrderIdentityPlugin } from '@mivend/plugin-order-identity';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { ReservationPlugin } from '@mivend/plugin-reservation';

import { ProductPhotoSyncService } from './product-photo-sync.service';
import { ContractFileSyncService } from './contract-file-sync.service';
import { createContractFileRecoveryTask } from './contract-file-recovery.scheduled-task';
import { ProductPhotoRecoveryService } from './product-photo-recovery.service';
import { createProductPhotoRecoveryTask } from './product-photo-recovery.scheduled-task';
import { ProductPhotoResolver } from './product-photo.resolver';
import { ResyncReplayClient } from './resync-replay.client';
import { ProductTaxCodeFlagService } from './product-tax-code-flag.service';
import { StockOrganizationReadService } from './stock-organization-read.service';
import { ProductCategoryFlagService } from './product-category-flag.service';
import { CharacteristicFacetService } from './characteristic-facet.service';
import { PropertyFacetLinkService } from './property-facet-link.service';
import { PropertyTypedValueService } from './property-typed-value.service';
import { CharacteristicFilterKeysService } from './characteristic-filter-keys.service';
import { CharacteristicFilterKeysResolver } from './characteristic-filter-keys.resolver';
import { PropertyLinkPatrolService } from './property-link-patrol.service';
import { createPropertyLinkPatrolTask } from './property-link-patrol.scheduled-task';
import { PropertyRelinkQueueService } from './property-relink-queue.service';
import { createPropertyRelinkTask } from './property-relink.scheduled-task';
import { ManufacturerFacetService } from './manufacturer-facet.service';
import { ManufacturerService } from './manufacturer.service';
import { ProductAncillaryDataService } from './product-ancillary-data.service';
import { ProductTaxCodeFlagResolver } from './product-tax-code-flag.resolver';
import { IntegrationOutboxService } from './integration-outbox.service';
import { IntegrationOutboxProcessorService } from './integration-outbox-processor.service';
import { createIntegrationOutboxTask } from './integration-outbox.scheduled-task';
import { IntegrationInboxHealthService } from './integration-inbox-health.service';
import { IntegrationInboxExpiryService } from './integration-inbox-expiry.service';
import { IntegrationInboxRetentionService } from './integration-inbox-retention.service';
import { IntegrationInboxService } from './integration-inbox.service';
import { IntegrationInboxProcessorService } from './integration-inbox-processor.service';
import {
    createIntegrationInboxBulkTask,
    createIntegrationInboxCriticalTask,
    createIntegrationInboxReplaySweepTask,
    createIntegrationInboxRetentionTask,
    createIntegrationInboxContactTask,
    createIntegrationInboxPropertyTask,
    createIntegrationInboxSalesDocumentTask,
    createIntegrationInboxUserTask,
} from './integration-inbox.scheduled-task';
import { createCreditLimitRecomputeTask } from './credit-limit-recompute.scheduled-task';
import { createCategoryTreeRecomputeTask } from './category-tree-recompute.scheduled-task';
import { createCollectionFiltersRecomputeTask } from './collection-filters-recompute.scheduled-task';
import { IntegrationInboxEventResolver } from './integration-inbox-event.resolver';
import { KafkaConsumerService } from './kafka-consumer.service';
import { KafkaConsumerBootstrapService } from './kafka-consumer-bootstrap.service';
import { KafkaStatusController } from './kafka-status.controller';
import {
    ERP_CALLBACK_DEV_PLACEHOLDER_KEY,
    isRestSurfaceEnabled,
    productionRejectValues,
} from 'shared';
import { MoqPlugin } from '@mivend/plugin-moq';
import { UnitLookupService } from './unit-lookup.service';
import { CurrencyResolver } from './currency-resolver.service';
import { OrganizationBankRequisitesService } from './organization-bank-requisites.service';
import { OrderLineResolver } from './handlers/order-line-resolver';
import { SkippedOrderLookup } from './handlers/skipped-order.lookup';
import { SearchResultSalesUnitResolver } from './search-result-sales-unit.resolver';
import { SearchResultPackagingLevelsResolver } from './search-result-packaging-levels.resolver';
import { SearchResultPackagingLevelsService } from './search-result-packaging-levels.service';
import { VariantSalesUnitService } from './variant-sales-unit.service';
import { ProductPackagingLevelsResolver } from './product-packaging-levels.resolver';
import { ProductPackagingLevelsService } from './product-packaging-levels.service';
import { TaxCategoryAutoCreateService } from './tax-category-auto-create.service';
import { TaxZoneService } from './tax-zone.service';
import { KafkaProducerService } from './kafka-producer.service';
import { SchemaRegistryClient } from './schema-registry.client';
import { OrderSubmittedListener } from './order-submitted.listener';
import { RebateSettlementReadyBuilder } from './rebate-settlement-ready.builder';
import { RebateSettlementReadyListener } from './rebate-settlement-ready.listener';
import { RebateSettlementResendSender } from './rebate-settlement-resend.sender';
import { RebateErpReconciliationService } from './rebate-erp-reconciliation.service';
import { RebateErpReconciliationResolver } from './rebate-erp-reconciliation.resolver';
import { RebatePlugin } from '@mivend/plugin-rebate';
import { VersionedEntityReconciler } from './versioned-entity.reconciler';
import { createVersionedEntityReconcilerTask } from './versioned-entity-reconciler.scheduled-task';
import { VersionedEntityListener } from './versioned-entity.listener';
import { VersionedEntityBuilders } from './versioned-entity-builders';
import { ContractCommandBuilder } from './contract-command.builder';
import { CounterpartyCommandBuilder } from './counterparty-command.builder';
import { TradingPointCommandBuilder } from './trading-point-command.builder';
import { OrderSubmittedReconciler } from './order-submitted-reconciler.service';
import { createOrderSubmittedReconcilerTask } from './order-submitted-reconciler.scheduled-task';
import { CategoryOverrideRecomputeListener } from './category-override-recompute.listener';
import { ERP_INTEGRATION_PLUGIN_OPTIONS, isEmailOnlyWorker } from './types';
import type { ErpIntegrationPluginOptions } from './types';
import { PLUGIN_ENTITIES } from './plugin-entities';
import { STREAM_HANDLERS } from './plugin-stream-handlers';
import { RebateSettlementSkipReasonResolver } from './rebate-settlement-skip-reason.resolver';
import { adminApiExtensions } from './api/admin.schema';
import { shopApiExtensions } from './api/shop.schema';
import { ProductManufacturerService } from './product-manufacturer.service';
import {
    ProductManufacturerResolver,
    SearchResultGalleryResolver,
    SearchResultManufacturerResolver,
} from './product-manufacturer.resolver';
import { ProductGalleryService } from './product-gallery.service';
import { ReconciliationSummaryClient } from './reconciliation-summary.client';
import { ReconciliationDiffClient } from './reconciliation-diff.client';
import { ReconciliationStateService } from './reconciliation-state.service';
import { ReconciliationHealService } from './reconciliation-heal.service';
import { ReconciliationLocalIdsService } from './reconciliation-local-ids.service';
import { ReconciliationLocalCountsService } from './reconciliation-local-counts.service';
import { ConsistencyPollerService } from './consistency/consistency-poller.service';
import { ConsistencyReportStore } from './consistency/consistency-report.store';
import { ConsistencyReportService } from './consistency/consistency-report.service';
import { ConsistencyReportResolver } from './consistency/consistency-report.resolver';
import {
    createConsistencyPollTask,
    createConsistencyRetentionTask,
} from './consistency/consistency-tasks';
import { ReconciliationService } from './reconciliation.service';
import { ReconciliationResolver } from './reconciliation.resolver';
import { createReconciliationTask } from './reconciliation.scheduled-task';
import { KafkaLagPollerService } from './kafka-lag-poller.service';
import { createKafkaLagPollTask } from './kafka-lag-poll.scheduled-task';
import { KafkaLagResolver } from './kafka-lag.resolver';
import { ExchangeHealthClient } from './exchange-health.client';
import { ExchangePrioritiesClient } from './exchange-priorities.client';
import { ExchangePrioritiesService } from './exchange-priorities.service';
import { ExchangeHealthPollerService } from './exchange-health-poller.service';
import { createExchangeHealthPollTask } from './exchange-health-poll.scheduled-task';
import { createExchangeStuckTaskTask } from './exchange-stuck-task.scheduled-task';
import { ExchangeHealthResolver } from './exchange-health.resolver';
import { ExchangeAttentionRuleResolver } from './exchange-attention-rule.resolver';
import { IntegrationStreamHealthResolver } from './integration-stream-health.resolver';
import { ExchangeAttentionRuleService } from './exchange-attention-rule.service';
import { IntegrationOutboxHealthService } from './integration-outbox-health.service';
import { ContractVersionClient } from './contract-version.client';
import { VariantUnitHealthService } from './variant-unit-health.service';
import { OrderLineAvailabilityService } from './order-checks/order-line-availability.service';
import { OrderCheckDataService } from './order-checks/order-check-data.service';
import { OrderCheckHealthService } from './order-checks/order-check-health.service';
import { OrderCheckProvidersRegistrar } from './order-checks/order-check-providers.registrar';
import { OrderSendHoldService } from './order-checks/order-send-hold.service';
import { HeldSendRedriveService } from './order-checks/held-send-redrive.service';
import { PointConfirmationExpiryService } from './order-checks/point-confirmation-expiry.service';
import { createHeldSendRedriveTask } from './order-checks/held-send-redrive.scheduled-task';
import { RejectedOrderHealthService } from './rejected-order-health.service';
import { UnsentOrderHealthService } from './unsent-order-health.service';
import { IntegrationEventListResolver } from './integration-event-list.resolver';
import { IntegrationEventListService } from './integration-event-list.service';
import { IntegrationInboxReplayStateService } from './integration-inbox-replay-state.service';
import { IntegrationInboxSupersededService } from './integration-inbox-superseded.service';
import { IntegrationInboxReplayService } from './integration-inbox-replay.service';
import { OrderLinesEditAdapter } from './order-lines-edit.adapter';
import { OrderCancellationAdapter } from './order-cancellation.adapter';
import { OutboundGateway } from './outbound-gateway';
import { IntegrationOutboxRecoveryService } from './integration-outbox-recovery.service';
import { IntegrationOutboxRecoveryResolver } from './integration-outbox-recovery.resolver';
import { OrderSubmittedBuilder } from './order-submitted.builder';
import { OrderReservationSource } from './order-reservation-source';
import { ERP_RECONCILIATION_NOTIFICATION_TYPE } from './notification-types';
import { POINT_CONFIRMATION_EXPIRED_SOURCE } from './order-checks/point-confirmation-expiry.service';

// Instance guards are runtime checks: the decorator runs before init() sets options.instanceType.
// kafkaEnabled gates Kafka even on central: 'central' permits Integration Service, not every run.
@VendurePlugin({
    imports: [
        PluginCommonModule,
        ErpOrderPlugin,
        CustomerPricingPlugin,
        PriceEntryPlugin,
        ExternalApprovalsPlugin,
        RetroBonusPlugin,
        RebatePlugin,
        SettlementPlugin,
        AccessControlPlugin,
        MoqPlugin,
        CounterpartyPlugin,
        DocumentsPlugin,
        ReservationPlugin,
        AcquiringPlugin,
        ChecksPlugin,
        OrderIdentityPlugin,
        NotificationPlugin,
    ],
    entities: PLUGIN_ENTITIES,
    exports: [StockOrganizationReadService, ManufacturerService],
    controllers: isRestSurfaceEnabled('ERP_CALLBACK_ENABLED', 'ERP_CALLBACK_API_KEY', {
        rejectValues: productionRejectValues(ERP_CALLBACK_DEV_PLACEHOLDER_KEY),
    })
        ? [KafkaStatusController]
        : [],
    providers: [
        registerNotificationTypes([
            ERP_RECONCILIATION_NOTIFICATION_TYPE,
            POINT_CONFIRMATION_EXPIRED_SOURCE,
        ]),
        IntegrationOutboxService,
        IntegrationOutboxProcessorService,
        IntegrationInboxService,
        IntegrationInboxRetentionService,
        IntegrationInboxExpiryService,
        IntegrationInboxHealthService,
        IntegrationInboxProcessorService,
        KafkaConsumerService,
        KafkaConsumerBootstrapService,
        ...STREAM_HANDLERS,
        ProductPhotoSyncService,
        ProductPhotoRecoveryService,
        ContractFileSyncService,
        ResyncReplayClient,
        UnitLookupService,
        CurrencyResolver,
        OrganizationBankRequisitesService,
        OrderLineResolver,
        SkippedOrderLookup,
        ProductPackagingLevelsService,
        VariantSalesUnitService,
        SearchResultPackagingLevelsService,
        TaxCategoryAutoCreateService,
        TaxZoneService,
        KafkaProducerService,
        SchemaRegistryClient,
        OrderSubmittedListener,
        RebateSettlementReadyListener,
        RebateSettlementResendSender,
        RebateErpReconciliationService,
        VersionedEntityListener,
        VersionedEntityReconciler,
        VersionedEntityBuilders,
        CounterpartyCommandBuilder,
        ContractCommandBuilder,
        TradingPointCommandBuilder,
        OrderSubmittedReconciler,
        OrderCancellationAdapter,
        OrderLinesEditAdapter,
        CategoryOverrideRecomputeListener,
        ProductTaxCodeFlagService,
        StockOrganizationReadService,
        ProductManufacturerService,
        ProductGalleryService,
        ProductCategoryFlagService,
        ManufacturerService,
        ManufacturerFacetService,
        CharacteristicFacetService,
        PropertyFacetLinkService,
        PropertyTypedValueService,
        CharacteristicFilterKeysService,
        PropertyRelinkQueueService,
        PropertyLinkPatrolService,
        ProductAncillaryDataService,
        ReconciliationSummaryClient,
        ReconciliationDiffClient,
        ReconciliationStateService,
        ReconciliationHealService,
        ReconciliationLocalIdsService,
        IntegrationOutboxHealthService,
        ExchangeAttentionRuleService,
        ContractVersionClient,
        VariantUnitHealthService,
        RejectedOrderHealthService,
        UnsentOrderHealthService,
        OrderCheckDataService,
        OrderLineAvailabilityService,
        OrderCheckProvidersRegistrar,
        OrderCheckHealthService,
        OrderSendHoldService,
        HeldSendRedriveService,
        PointConfirmationExpiryService,
        IntegrationEventListService,
        IntegrationInboxReplayService,
        IntegrationInboxReplayStateService,
        IntegrationInboxSupersededService,
        OutboundGateway,
        IntegrationOutboxRecoveryService,
        OrderSubmittedBuilder,
        RebateSettlementReadyBuilder,
        OrderReservationSource,
        ReconciliationLocalCountsService,
        ReconciliationService,
        ConsistencyReportStore,
        ConsistencyReportService,
        ConsistencyPollerService,
        KafkaLagPollerService,
        ExchangeHealthClient,
        ExchangePrioritiesClient,
        ExchangePrioritiesService,
        ExchangeHealthPollerService,
        {
            provide: ERP_INTEGRATION_PLUGIN_OPTIONS,
            useFactory: (): ErpIntegrationPluginOptions => ErpIntegrationPlugin.options,
        },
    ],
    adminApiExtensions: {
        schema: adminApiExtensions,
        resolvers: [
            IntegrationInboxEventResolver,
            ProductTaxCodeFlagResolver,
            ReconciliationResolver,
            ConsistencyReportResolver,
            KafkaLagResolver,
            ExchangeHealthResolver,
            IntegrationStreamHealthResolver,
            ExchangeAttentionRuleResolver,
            IntegrationEventListResolver,
            IntegrationOutboxRecoveryResolver,
            RebateErpReconciliationResolver,
            RebateSettlementSkipReasonResolver,
            ProductPhotoResolver,
            CharacteristicFilterKeysResolver,
        ],
    },
    shopApiExtensions: {
        schema: shopApiExtensions,
        resolvers: [
            ProductManufacturerResolver,
            ProductPackagingLevelsResolver,
            SearchResultSalesUnitResolver,
            SearchResultPackagingLevelsResolver,
            SearchResultManufacturerResolver,
            SearchResultGalleryResolver,
        ],
    },
    configuration: (config: RuntimeVendureConfig): RuntimeVendureConfig => {
        // worker-email.ts never runs erp-integration's own tasks (#149) — see isEmailOnlyWorker.
        if (!isEmailOnlyWorker(config.jobQueueOptions?.activeQueues)) {
            config.schedulerOptions.tasks = [
                ...(config.schedulerOptions.tasks ?? []),
                createIntegrationInboxCriticalTask(ErpIntegrationPlugin.options),
                createIntegrationInboxUserTask(ErpIntegrationPlugin.options),
                createIntegrationInboxBulkTask(ErpIntegrationPlugin.options),
                createIntegrationInboxContactTask(ErpIntegrationPlugin.options),
                createIntegrationInboxSalesDocumentTask(ErpIntegrationPlugin.options),
                createIntegrationInboxPropertyTask(ErpIntegrationPlugin.options),
                createPropertyRelinkTask(ErpIntegrationPlugin.options),
                createPropertyLinkPatrolTask(ErpIntegrationPlugin.options),
                createIntegrationInboxRetentionTask(ErpIntegrationPlugin.options),
                createIntegrationInboxReplaySweepTask(ErpIntegrationPlugin.options),
                createIntegrationOutboxTask(ErpIntegrationPlugin.options),
                createHeldSendRedriveTask(ErpIntegrationPlugin.options),
                createOrderSubmittedReconcilerTask(ErpIntegrationPlugin.options),
                createVersionedEntityReconcilerTask(ErpIntegrationPlugin.options),
                createCollectionFiltersRecomputeTask(ErpIntegrationPlugin.options),
                createCategoryTreeRecomputeTask(ErpIntegrationPlugin.options),
                createCreditLimitRecomputeTask(ErpIntegrationPlugin.options),
                createReconciliationTask(ErpIntegrationPlugin.options),
                createConsistencyPollTask(ErpIntegrationPlugin.options),
                createConsistencyRetentionTask(ErpIntegrationPlugin.options),
                createKafkaLagPollTask(ErpIntegrationPlugin.options),
                createExchangeHealthPollTask(ErpIntegrationPlugin.options),
                createExchangeStuckTaskTask(ErpIntegrationPlugin.options),
                createProductPhotoRecoveryTask(ErpIntegrationPlugin.options),
                createContractFileRecoveryTask(ErpIntegrationPlugin.options),
            ];
        }
        return config;
    },
    compatibility: '>0.0.0',
})
export class ErpIntegrationPlugin {
    static options: ErpIntegrationPluginOptions;

    static init(options: ErpIntegrationPluginOptions): Type<ErpIntegrationPlugin> {
        this.options = options;
        return ErpIntegrationPlugin;
    }
}
