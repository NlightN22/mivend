import { SpecialTermsContractDependent } from './special-terms-contract-dependent';
import {
    LanguageCode,
    PluginCommonModule,
    RuntimeVendureConfig,
    VendurePlugin,
} from '@vendure/core';
import { StaffSearchPlugin } from '@mivend/plugin-staff-search';
import { DiscountRegistrySearchProvider } from './discount-registry-search.provider';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { CommercialPoliciesPlugin } from '@mivend/plugin-commercial-policies';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { ErpOrderPlugin } from '@mivend/plugin-erp-order';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { RebatePlugin } from '@mivend/plugin-rebate';
import { documentTemplateSchema } from './document-template.schema';
import { DocumentTemplateResolver } from './document-template.resolver';
import { DocumentTemplateService } from './document-template.service';
import { LINE_PRICE_CHECK, ReservationPlugin } from '@mivend/plugin-reservation';
import { VariantPriceCheck } from './variant-price-check';

import { NotificationPlugin } from '@mivend/plugin-notification';
import { marketingBudgetProcess } from './marketing-budget.process';
import { marketingBudgetProviders } from './marketing-budget.providers';
import { MarketingActivityRebateService } from './marketing-activity-rebate.service';
import { MarketingActivityResolver } from './marketing-activity.resolver';
import { MarketingActivityPriceTypesResolver } from './marketing-activity-price-types.resolver';
import { PartnerCounterpartyScopeService } from './partner-counterparty-scope.service';
import { marketingActivitySchema } from './marketing-activity.schema';
import { MarketingActivityService } from './marketing-activity.service';
import { DiscountGrantApplyService } from './discount-grant-apply.service';
import { DiscountGrantSeedService } from './discount-grant-seed.service';
import { DiscountGrantWorkRequestService } from './discount-grant-work-request.service';
import { DiscountGrantDraftResolver } from './discount-grant-draft.resolver';
import { DiscountGrantDraftService } from './discount-grant-draft.service';
import { GrantBenefitService } from './grant-benefit.service';
import { GrantBelowFloorService } from './grant-below-floor.service';
import { BelowFloorExemptionService } from './below-floor-exemption.service';
import { GrantFloorCoverageService } from './grant-floor-coverage.service';
import { GrantFloorScanService } from './grant-floor-scan.service';
import { GrantRequestPort } from './grant-request.port';
import {
    DiscountRuleAdminResolver,
    OrderLineDiscountResolver,
    PriceEntryAdminResolver,
    ProductVariantPriceResolver,
} from './price-entry.resolver';
import { concatAST } from 'graphql';
import { clientTermsSchema } from './client-terms.schema';
import { ClientTermsResolver } from './client-terms.resolver';
import { ClientTermsReadService } from './client-terms-read.service';
import { PriceExplanationService } from './price-explanation.service';
import { VariantWinnerService } from './variant-winner.service';
import { CartBenefitsService } from './cart-benefits.service';
import { adminApiSchema, shopApiSchema } from './price-entry.schema';
import { discountRegistrySchema } from './discount-registry.schema';
import { MarketingActivityResultsResolver } from './marketing-activity-results.resolver';
import { marketingActivityResultsSchema } from './marketing-activity-results.schema';
import { MarketingActivityResultsService } from './marketing-activity-results.service';
import { SpecialTermsEconomicsResolver } from './special-terms-economics.resolver';
import { specialTermsEconomicsSchema } from './special-terms-economics.schema';
import { SpecialTermsEconomicsService } from './special-terms-economics.service';
import { specialTermsEconomicsProviders } from './special-terms-economics.providers';
import { DiscountSetupResolver } from './discount-setup.resolver';
import { DiscountSetupListService } from './discount-setup-list.service';
import { discountSetupSchema } from './discount-setup.schema';
import { orderLineDiscountSchema } from './order-line-discount.schema';
import { orderBenefitsAdminSchema } from './order-benefits-admin.schema';
import { OrderBenefitsAdminResolver } from './order-benefits-admin.resolver';
import { OrderLineLadderTraceResolver } from './order-line-ladder-trace.resolver';
import { orderLineLadderTraceSchema } from './order-line-ladder-trace.schema';
import { OrderLineLadderTraceService } from './order-line-ladder-trace.service';
import { OrderLineDiscountAdminResolver } from './order-line-discount-admin.resolver';
import { priceDecisionTraceProcess } from './price-decision-trace.process';
import { PriceDecisionTraceResolver } from './price-decision-trace.resolver';
import { priceDecisionTraceSchema } from './price-decision-trace.schema';
import { PriceDecisionTraceService } from './price-decision-trace.service';
import { PriceDecisionTraceReadService } from './price-decision-trace-read.service';
import { PriceDecisionTraceCleanupService } from './price-decision-trace-cleanup.service';
import { createPriceDecisionTraceCleanupTask } from './price-decision-trace-cleanup.scheduled-task';
import { LineDiscountService } from './line-discount.service';
import { OrderLineDiscountService } from './order-line-discount.service';
import { PriceAdjustmentResolver } from './price-adjustment.resolver';
import { DiscountGrantResolver } from './discount-grant.resolver';
import { SpecialTermsPriceTypeService } from './special-terms-price-type.service';
import { DiscountGrantStopService } from './discount-grant-stop.service';
import { GrantClientNamesResolver, RegistryClientNamesResolver } from './client-names.resolver';
import { DiscountRegistryResolver } from './discount-registry.resolver';
import { PriceEntryService } from './price-entry.service';
import { FloorPriceService } from './floor-price.service';
import { LiveRebateReserveProvider, RebateReserveProvider } from './rebate-reserve.provider';
import { OrderFloorFactsService } from './order-floor-facts.service';
import { OrderManualDiscountFactsService } from './order-manual-discount-facts.service';
import { DiscountRuleService } from './discount-rule.service';
import { PromoDiscountRuleService } from './promo-discount-rule.service';
import { DiscountConditionKindBootstrapService } from './discount-condition-kind-bootstrap.service';
import { DiscountSetupRulesService } from './discount-setup-rules.service';
import { DiscountSetupReclassifyService } from './discount-setup-reclassify.service';
import { DiscountSetupService } from './discount-setup.service';
import { OrderLineContextService } from './order-line-context.service';
import { CatalogPricingService } from './catalog-pricing.service';
import { OrderRepricedTraceRegistrar } from './order-repriced-trace.registrar';
import { OrderLinesEditBudgetAdapter } from './order-lines-edit-budget.adapter';
import { QualifyingLinesService } from './qualifying-lines';
import { PriceResolutionService } from './price-resolution.service';
import { TierProgressService } from './tier-progress.service';
import { OrderDiscountService } from './order-discount.service';
import { OrderDiscountPromotionBootstrapService } from './order-discount-promotion-bootstrap.service';
import { orderDiscountAction, orderDiscountCondition } from './order-discount.promotion';
import { OrderFloorPriceCheck } from './order-floor-price.check';
import { PriceAdjustmentFloorCheck } from './price-adjustment-floor.check';
import { SpecialTermsCommitmentCheck } from './special-terms-commitment.check';
import { SpecialTermsCapCheck } from './special-terms-cap.check';
import { SpecialTermsCapService } from './special-terms-cap.service';
import { SpecialTermsLimitResolver } from './special-terms-limit.resolver';
import { specialTermsLimitSchema } from './special-terms-limit.schema';
import { SpecialTermsLimitService } from './special-terms-limit.service';
import { PriceAdjustmentService } from './price-adjustment.service';
import { DiscountGrantService } from './discount-grant.service';
import { DiscountRegistryService } from './discount-registry.service';
import { GrantedDiscountService } from './granted-discount.service';
import { DocumentScopeOwnerService } from './document-scope-owner.service';
import { DocumentScopePort } from './document-scope.port';
import { PRICE_ENTRY_ENTITIES } from './price-entry.entities';
import { SPECIAL_TERMS_FORM_PARTS } from './special-terms-form/special-terms-form.parts';
import { SPECIAL_TERMS_SIGNED_PAPER_PARTS } from './special-terms-signed-paper/special-terms-signed-paper.parts';

@VendurePlugin({
    imports: [
        StaffSearchPlugin,
        PluginCommonModule,
        AccessControlPlugin,
        ChecksPlugin,
        CommercialPoliciesPlugin,
        CounterpartyPlugin,
        ErpOrderPlugin,
        NumberingPlugin,
        RebatePlugin,
        NotificationPlugin,
        ReservationPlugin,
    ],
    entities: PRICE_ENTRY_ENTITIES,
    controllers: [...SPECIAL_TERMS_FORM_PARTS.controllers],
    shopApiExtensions: {
        schema: concatAST([shopApiSchema, clientTermsSchema]),
        resolvers: [ProductVariantPriceResolver, OrderLineDiscountResolver, ClientTermsResolver],
    },
    adminApiExtensions: {
        schema: concatAST([
            adminApiSchema,
            orderLineDiscountSchema,
            discountSetupSchema,
            discountRegistrySchema,
            marketingActivitySchema,
            priceDecisionTraceSchema,
            specialTermsEconomicsSchema,
            marketingActivityResultsSchema,
            documentTemplateSchema,
            orderBenefitsAdminSchema,
            orderLineLadderTraceSchema,
            SPECIAL_TERMS_FORM_PARTS.schema,
            SPECIAL_TERMS_SIGNED_PAPER_PARTS.schema,
            specialTermsLimitSchema,
        ]),
        resolvers: [
            PriceEntryAdminResolver,
            DiscountRuleAdminResolver,
            PriceAdjustmentResolver,
            DiscountGrantResolver,
            DiscountGrantDraftResolver,
            DiscountRegistryResolver,
            RegistryClientNamesResolver,
            GrantClientNamesResolver,
            MarketingActivityResolver,
            MarketingActivityPriceTypesResolver,
            OrderLineDiscountAdminResolver,
            DiscountSetupResolver,
            PriceDecisionTraceResolver,
            SpecialTermsEconomicsResolver,
            MarketingActivityResultsResolver,
            DocumentTemplateResolver,
            OrderBenefitsAdminResolver,
            OrderLineLadderTraceResolver,
            ...SPECIAL_TERMS_FORM_PARTS.resolvers,
            ...SPECIAL_TERMS_SIGNED_PAPER_PARTS.resolvers,
            SpecialTermsLimitResolver,
        ],
    },
    providers: [
        SpecialTermsContractDependent,
        ...SPECIAL_TERMS_FORM_PARTS.providers,
        ...SPECIAL_TERMS_SIGNED_PAPER_PARTS.providers,
        DiscountRegistrySearchProvider,
        MarketingActivityService,
        MarketingActivityRebateService,
        ...marketingBudgetProviders,
        DocumentTemplateService,
        DiscountGrantStopService,
        PartnerCounterpartyScopeService,
        VariantPriceCheck,
        { provide: LINE_PRICE_CHECK, useExisting: VariantPriceCheck },
        PriceEntryService,
        FloorPriceService,
        { provide: RebateReserveProvider, useClass: LiveRebateReserveProvider },
        OrderFloorFactsService,
        OrderManualDiscountFactsService,
        DiscountRuleService,
        PromoDiscountRuleService,
        DiscountSetupService,
        DiscountSetupListService,
        DiscountSetupRulesService,
        DiscountConditionKindBootstrapService,
        DiscountSetupReclassifyService,
        QualifyingLinesService,
        PriceResolutionService,
        CatalogPricingService,
        OrderLineContextService,
        TierProgressService,
        OrderDiscountService,
        OrderDiscountPromotionBootstrapService,
        PriceAdjustmentFloorCheck,
        SpecialTermsCommitmentCheck,
        SpecialTermsCapCheck,
        SpecialTermsCapService,
        SpecialTermsLimitService,
        OrderFloorPriceCheck,
        PriceAdjustmentService,
        DiscountGrantService,
        SpecialTermsPriceTypeService,
        DiscountGrantApplyService,
        DiscountGrantWorkRequestService,
        DiscountGrantDraftService,
        GrantBelowFloorService,
        GrantBenefitService,
        GrantFloorCoverageService,
        BelowFloorExemptionService,
        GrantFloorScanService,
        DiscountGrantSeedService,
        GrantRequestPort,
        DocumentScopePort,
        DocumentScopeOwnerService,
        DiscountRegistryService,
        ...specialTermsEconomicsProviders,
        MarketingActivityResultsService,
        GrantedDiscountService,
        LineDiscountService,
        OrderLineDiscountService,
        PriceDecisionTraceService,
        OrderRepricedTraceRegistrar,
        OrderLinesEditBudgetAdapter,
        PriceDecisionTraceReadService,
        ClientTermsReadService,
        PriceExplanationService,
        VariantWinnerService,
        CartBenefitsService,
        OrderLineLadderTraceService,
        PriceDecisionTraceCleanupService,
    ],
    exports: [
        PriceEntryService,
        OrderFloorFactsService,
        OrderManualDiscountFactsService,
        DiscountRuleService,
        PromoDiscountRuleService,
        DiscountSetupService,
        GrantedDiscountService,
        PriceResolutionService,
        CatalogPricingService,
        DiscountGrantApplyService,
        DiscountGrantSeedService,
        GrantRequestPort,
        DocumentScopePort,
        DocumentScopeOwnerService,
        SpecialTermsEconomicsService,
    ],
    configuration: (config: RuntimeVendureConfig) => {
        config.promotionOptions.promotionConditions = [
            ...(config.promotionOptions.promotionConditions ?? []),
            orderDiscountCondition,
        ];
        config.promotionOptions.promotionActions = [
            ...(config.promotionOptions.promotionActions ?? []),
            orderDiscountAction,
        ];
        config.orderOptions.process = [
            ...(config.orderOptions.process ?? []),
            marketingBudgetProcess,
            priceDecisionTraceProcess,
        ];
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createPriceDecisionTraceCleanupTask(),
        ];
        config.customFields.OrderLine = [
            ...(config.customFields.OrderLine ?? []),
            {
                name: 'manualUnitPrice',
                type: 'int' as const,
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'Manual unit price override' }],
                description: [
                    {
                        languageCode: LanguageCode.en,
                        value: 'Set by PriceAdjustmentService when a manager-adjusted price is applied — see CustomerPriceCalculationStrategy.',
                    },
                ],
            },
            {
                name: 'manualPriceReason',
                type: 'string' as const,
                public: false,
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'Manual price override reason' }],
            },
            {
                name: 'manualPriceSetterErpId',
                type: 'string' as const,
                public: false,
                nullable: true,
                label: [
                    { languageCode: LanguageCode.en, value: 'ERP id of the manual price setter' },
                ],
            },
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class PriceEntryPlugin {}
