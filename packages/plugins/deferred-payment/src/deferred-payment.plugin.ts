import {
    LanguageCode,
    PluginCommonModule,
    RuntimeVendureConfig,
    VendurePlugin,
} from '@vendure/core';

import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { PartnersPlugin } from '@mivend/plugin-partners';
import { PriceEntryPlugin } from '@mivend/plugin-price-entry';
import { ReservationPlugin } from '@mivend/plugin-reservation';
import { SettlementPlugin } from '@mivend/plugin-settlement';
import { DEFAULT_DEFERRED_ORDER_MAX_AGE_DAYS } from './constants';
import { OpenDeferredExposureService } from './open-deferred-exposure.service';
import { PartnerCreditExposureService } from './partner-credit-exposure.service';
import { DeferredCreditAssessmentService } from './deferred-credit-assessment.service';
import { DeferredCreditShopResolver } from './api/shop.resolver';
import { CreditFlagService } from './credit-flag.service';
import { PlacementConfirmationCheckRegistrar } from './placement-confirmation-check.registrar';
import { CreditLimitCheckRegistrar } from './credit-limit-check.registrar';
import { CreditFlagAdminResolver, OrderCreditFlagResolver } from './api/admin.resolver';
import { OrderShippableAdminResolver, OrderShippableShopResolver } from './api/shippable.resolver';
import { adminApiExtensions } from './api/admin.schema';
import { CreditSummaryAdminResolver, CreditSummaryShopResolver } from './api/summary.resolver';
import { CreditSummaryService } from './credit-summary.service';
import { shopApiExtensions } from './api/shop.schema';
import { OverdueDaysAdapter } from './overdue-days.adapter';
import { OrderShippableAmountService } from './order-shippable-amount.service';
import { CreditPlacementService } from './credit-placement.service';

// Credit control is a policy applied by every payment-form handler via CreditPlacementService.
@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        ChecksPlugin,
        CounterpartyPlugin,
        ErpOrderPlugin,
        PartnersPlugin,
        PriceEntryPlugin,
        ReservationPlugin,
        SettlementPlugin,
    ],
    shopApiExtensions: {
        schema: shopApiExtensions,
        resolvers: [
            DeferredCreditShopResolver,
            CreditSummaryShopResolver,
            OrderShippableShopResolver,
        ],
    },
    adminApiExtensions: {
        schema: adminApiExtensions,
        resolvers: [
            OrderCreditFlagResolver,
            CreditFlagAdminResolver,
            CreditSummaryAdminResolver,
            OrderShippableAdminResolver,
        ],
    },
    providers: [
        CreditFlagService,
        CreditPlacementService,
        OpenDeferredExposureService,
        PartnerCreditExposureService,
        CreditSummaryService,
        DeferredCreditAssessmentService,
        OverdueDaysAdapter,
        OrderShippableAmountService,
        CreditLimitCheckRegistrar,
        PlacementConfirmationCheckRegistrar,
    ],
    exports: [
        CreditPlacementService,
        OpenDeferredExposureService,
        PartnerCreditExposureService,
        DeferredCreditAssessmentService,
        OverdueDaysAdapter,
    ],
    configuration: (config: RuntimeVendureConfig) => {
        config.customFields.GlobalSettings = [
            ...(config.customFields.GlobalSettings ?? []),
            {
                name: 'deferredOrderMaxAgeDays',
                type: 'int' as const,
                nullable: true,
                public: false,
                defaultValue: DEFAULT_DEFERRED_ORDER_MAX_AGE_DAYS,
                label: [
                    {
                        languageCode: LanguageCode.en,
                        value: 'Deferred orders: stop counting against the credit limit after (days)',
                    },
                ],
            },
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class DeferredPaymentPlugin {}
