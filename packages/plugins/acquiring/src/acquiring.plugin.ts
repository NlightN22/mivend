import { Kind } from 'graphql';
import { StaffSearchPlugin } from '@mivend/plugin-staff-search';
import { ProformaInvoiceSearchProvider } from './proforma-invoice-search.provider';
import { ProformaInvoiceRefLoader } from './proforma-invoice-ref-loader.service';
import {
    LanguageCode,
    PluginCommonModule,
    RuntimeVendureConfig,
    Type,
    VendurePlugin,
} from '@vendure/core';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { NotificationPlugin, registerNotificationTypes } from '@mivend/plugin-notification';
import { NumberingPlugin } from '@mivend/plugin-numbering';

import { Dispute } from './entities/dispute.entity';
import { FiscalReceipt } from './entities/fiscal-receipt.entity';
import { IdempotencyKey } from './entities/idempotency-key.entity';
import { IncomingPaymentEvent } from './entities/incoming-payment-event.entity';
import { ProformaInvoice } from './entities/proforma-invoice.entity';
import { PaymentAttempt } from './entities/payment-attempt.entity';
import { PaymentReconciliationIssue } from './entities/payment-reconciliation-issue.entity';
import { PaymentRefund } from './entities/payment-refund.entity';
import { SettlementEntry } from './entities/settlement-entry.entity';
import { DisputeService } from './dispute.service';
import { IdempotencyService } from './idempotency.service';
import { InboxService } from './inbox.service';
import { ProformaInvoiceService } from './proforma-invoice.service';
import { ProformaInvoiceIssuingService } from './proforma-invoice-issuing.service';
import { PaymentAttemptService } from './payment-attempt.service';
import { PaymentAttemptQueryService } from './payment-attempt-query.service';
import { PaymentInboxProcessorService } from './payment-inbox-processor.service';
import { contractOrderGuard } from './contract-order-guard';
import { OrderDataChecksRegistrar } from './order-data-checks.registrar';
import { organizationOrderGuard } from './organization-order-guard';
import { createPaymentInboxTask } from './payment-inbox.scheduled-task';
import { PaymentEventListener } from './payment-event.listener';
import { PaymentReconciliationIssueService } from './payment-reconciliation-issue.service';
import { PaymentRefundService } from './payment-refund.service';
import { SettlementEntryService } from './settlement-entry.service';
import { ProformaInvoiceDetailService } from './proforma-invoice-detail.service';
import { ProformaInvoiceDetailFieldResolver } from './proforma-invoice-detail.resolver';
import { ProformaInvoiceVisibilityService } from './proforma-invoice-visibility.service';
import { PaymentVisibilityService } from './payment-visibility.service';
import { OfflineTermsBootstrapService } from './offline-terms-bootstrap.service';
import { CashBootstrapService } from './cash-bootstrap.service';
import { PaymentReceivedService } from './payment-received.service';
import { PaymentReceivedResolver } from './payment-received.resolver';
import {
    ProformaInvoiceAdminResolver,
    ProformaInvoiceShopResolver,
    ProformaInvoiceFieldResolver,
} from './proforma-invoice.resolver';
import {
    ProformaInvoiceRequestAdminResolver,
    ProformaInvoiceRequestShopResolver,
} from './proforma-invoice-request.resolver';
import { PaymentAdminResolver } from './payment-admin.resolver';
import { PaymentFieldResolver, PaymentShopResolver } from './payment.resolver';
import { AdminProformaInvoiceVisibilityResolver } from './admin-proforma-invoice-visibility.resolver';
import { AdminPaymentVisibilityResolver } from './admin-payment-visibility.resolver';
import { AdminPaymentCardResolver, PaymentCardFieldResolver } from './payment-card.resolver';
import { PaymentCardLoader } from './payment-card.loader';
import { AdminOrderPaymentViewResolver } from './admin-order-payment-view.resolver';
import { PaymentReconciliationIssueResolver } from './payment-reconciliation-issue.resolver';
import { adminApiExtensions } from './api/admin.schema';
import { paymentCardSchema } from './api/payment-card.schema';
import { shopApiExtensions } from './api/shop.schema';
import { ContractProformaInvoiceService } from './contract-proforma-invoice.service';
import { VariantOrganizationHealthResolver } from './variant-organization-health.resolver';
import { VariantOrganizationHealthService } from './variant-organization-health.service';
import { ProductVariantAvailabilityResolver } from './variant-availability.resolver';
import { ProformaInvoiceWithdrawService } from './proforma-invoice-withdraw.service';
import { ProformaInvoiceOrderCancelService } from './proforma-invoice-order-cancel.service';
import { proformaInvoiceCancelProcess } from './proforma-invoice-cancel.process';
import { ACQUIRING_PLUGIN_OPTIONS } from './types';
import type { AcquiringPluginOptions } from './types';
import { PAYMENT_RECONCILIATION_NOTIFICATION_TYPE } from './notification-types';
import { ContractProformaPurgeService } from './contract-proforma-purge.service';

@VendurePlugin({
    imports: [
        StaffSearchPlugin,
        PluginCommonModule,
        CounterpartyPlugin,
        AccessControlPlugin,
        ChecksPlugin,
        ErpOrderPlugin,
        NotificationPlugin,
        NumberingPlugin,
    ],
    entities: [
        ProformaInvoice,
        PaymentAttempt,
        FiscalReceipt,
        PaymentRefund,
        Dispute,
        SettlementEntry,
        PaymentReconciliationIssue,
        IdempotencyKey,
        IncomingPaymentEvent,
    ],
    providers: [
        registerNotificationTypes([PAYMENT_RECONCILIATION_NOTIFICATION_TYPE]),
        ProformaInvoiceSearchProvider,
        ContractProformaPurgeService,
        ContractProformaInvoiceService,
        IdempotencyService,
        InboxService,
        ProformaInvoiceService,
        ProformaInvoiceIssuingService,
        ProformaInvoiceRefLoader,
        PaymentCardLoader,
        ProformaInvoiceWithdrawService,
        ProformaInvoiceOrderCancelService,
        PaymentAttemptService,
        PaymentAttemptQueryService,
        SettlementEntryService,
        PaymentInboxProcessorService,
        PaymentEventListener,
        PaymentReconciliationIssueService,
        PaymentRefundService,
        DisputeService,
        ProformaInvoiceVisibilityService,
        ProformaInvoiceDetailService,
        PaymentVisibilityService,
        OfflineTermsBootstrapService,
        CashBootstrapService,
        PaymentReceivedService,
        VariantOrganizationHealthService,
        OrderDataChecksRegistrar,
        {
            provide: ACQUIRING_PLUGIN_OPTIONS,
            useFactory: (): AcquiringPluginOptions => AcquiringPlugin.options,
        },
    ],
    exports: [
        ContractProformaPurgeService,
        IdempotencyService,
        InboxService,
        ProformaInvoiceService,
        ProformaInvoiceIssuingService,
        PaymentAttemptService,
        SettlementEntryService,
    ],
    adminApiExtensions: {
        schema: {
            kind: Kind.DOCUMENT,
            definitions: [...adminApiExtensions.definitions, ...paymentCardSchema.definitions],
        },
        resolvers: [
            ProformaInvoiceAdminResolver,
            ProformaInvoiceRequestAdminResolver,
            PaymentAdminResolver,
            AdminProformaInvoiceVisibilityResolver,
            ProformaInvoiceDetailFieldResolver,
            AdminPaymentVisibilityResolver,
            AdminPaymentCardResolver,
            PaymentCardFieldResolver,
            AdminOrderPaymentViewResolver,
            PaymentReconciliationIssueResolver,
            VariantOrganizationHealthResolver,
            PaymentReceivedResolver,
            // Must be registered for both admin and shop API extensions; otherwise the field has no resolver.
            ProformaInvoiceFieldResolver,
        ],
    },
    shopApiExtensions: {
        schema: shopApiExtensions,
        resolvers: [
            ProformaInvoiceShopResolver,
            ProformaInvoiceRequestShopResolver,
            ProformaInvoiceFieldResolver,
            PaymentShopResolver,
            PaymentFieldResolver,
            ProductVariantAvailabilityResolver,
        ],
    },
    configuration: (config: RuntimeVendureConfig): RuntimeVendureConfig => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createPaymentInboxTask(AcquiringPlugin.options),
        ];
        config.customFields.OrderLine = [
            ...(config.customFields.OrderLine ?? []),
            {
                name: 'organizationId',
                type: 'int' as const,
                nullable: true,
                public: false,
                label: [{ languageCode: LanguageCode.en, value: 'Organization' }],
                description: [
                    {
                        languageCode: LanguageCode.en,
                        value: 'Seller organization, stamped from the variant when checkout starts.',
                    },
                ],
            },
        ];
        config.orderOptions.process = [
            ...(config.orderOptions.process ?? []),
            organizationOrderGuard,
            contractOrderGuard,
            proformaInvoiceCancelProcess,
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class AcquiringPlugin {
    static options: AcquiringPluginOptions;

    static init(options: AcquiringPluginOptions): Type<AcquiringPlugin> {
        this.options = options;
        return AcquiringPlugin;
    }
}
