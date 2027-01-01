import {
    CreditWarningAdminResolver,
    CreditWarningService,
    CreditWarningShopResolver,
    DEFAULT_CREDIT_WARNING_PERCENT,
} from './credit-warning';
import { creditWarningAdminSchema, creditWarningShopSchema } from './credit-warning.schema';
import { ErpIdLookupService } from './erp-id-lookup.service';
import { StaffSearchPlugin } from '@mivend/plugin-staff-search';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { CounterpartySearchProvider } from './counterparty-search.provider';
import { CounterpartyBatchLoaders } from './counterparty-batch-loaders.service';
import { CounterpartyCardResolver } from './counterparty-card.resolver';
import { CounterpartyLastOrderResolver } from './counterparty-last-order.resolver';
import {
    LanguageCode,
    PluginCommonModule,
    RuntimeVendureConfig,
    VendurePlugin,
} from '@vendure/core';
import { CustomerPricingPlugin } from '@mivend/plugin-customer-pricing';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { VersioningPlugin } from '@mivend/plugin-versioning';
import { SessionManagementPlugin } from '@mivend/plugin-session-management';

import { CounterpartyConsumer } from './consumers/counterparty.consumer';
import { TradingPointConsumer } from './consumers/trading-point.consumer';
import { Counterparty } from './entities/counterparty.entity';
import { ContactPerson } from './entities/contact-person.entity';
import { ContactPoint } from './entities/contact-point.entity';
import { ContactRole } from './entities/contact-role.entity';
import { CounterpartyContactPoint } from './entities/counterparty-contact-point.entity';
import { TradingPointContactPoint } from './entities/trading-point-contact-point.entity';
import { ContactPersonContactPoint } from './entities/contact-person-contact-point.entity';
import { AdministratorContactPoint } from './entities/administrator-contact-point.entity';
import { OrganizationContactPoint } from './entities/organization-contact-point.entity';
import { CounterpartyContactPerson } from './entities/counterparty-contact-person.entity';
import { ContactPointService } from './contact-point.service';
import { ErpContactPersonService } from './erp-contact-person.service';
import { CounterpartySite } from './entities/counterparty-site.entity';
import { TradingPoint } from './entities/trading-point.entity';
import { TradingPointNumberSubscriber } from './trading-point-number.subscriber';
import { ContractPowerOfAttorneyErp } from './entities/contract-power-of-attorney-erp.entity';
import { PowerOfAttorneyErpService } from './power-of-attorney-erp.service';
import { PowerOfAttorneyListResolver } from './power-of-attorney-list/power-of-attorney-list.resolver';
import { powerOfAttorneyListSchema } from './power-of-attorney-list/power-of-attorney-list.schema';
import { PowerOfAttorneyListService } from './power-of-attorney-list/power-of-attorney-list.service';
import { TradingPointErp } from './entities/trading-point-erp.entity';
import { CounterpartyErp } from './entities/counterparty-erp.entity';
import { ContractErp } from './entities/contract-erp.entity';
import { ContractTypeSetting } from './entities/contract-type-setting.entity';
import { ContractAmendmentService } from './contract-amendment.service';
import {
    createContractCloserTask,
    type CounterpartyPluginOptions,
} from './contract-closer.scheduled-task';
import { ContractAutoRenewService } from './contract-auto-renew.service';
import { createContractAutoRenewTask } from './contract-auto-renew.scheduled-task';
import { ContractCloserService } from './contract-closer.service';
import { ContractDependentRegistry } from './contract-dependent.registry';
import { ContractEditResolver } from './contract-edit.resolver';
import { ContractExpiringListService } from './contract-expiring-list.service';
import { ContractCommitmentConsumptionService } from './contract-commitment-consumption.service';
import { ContractCommitmentReadService } from './contract-commitment-read.service';
import { ContractCommitmentResolver } from './contract-commitment.resolver';
import { contractCommitmentSchema } from './contract-commitment.schema';
import { ContractCommitmentService } from './contract-commitment.service';
import { ContractConsumptionPort } from './contract-consumption.port';
import { CounterpartyTurnoverPort } from './counterparty-turnover.port';
import { CounterpartyMarginPort } from './counterparty-margin.port';
import { PartnerCommitmentFactPort } from './partner-commitment-fact.port';
import { PortalPartnerGate } from './portal-partner.gate';
import { ContractRenewalExecutor } from './contract-renewal.executor';
import { ContractRegisterResolver } from './contract-register.resolver';
import { ContractRegisterService } from './contract-register.service';
import { contractRegisterSchema } from './contract-register.schema';
import { ContractRenewalResolver } from './contract-renewal.resolver';
import { contractRenewalSchema } from './contract-renewal.schema';
import { ContractRenewalService } from './contract-renewal.service';
import { contractEditSchema } from './contract-edit.schema';
import { ContractEditService } from './contract-edit.service';
import { ContractEquipmentBlockService } from './contract-equipment-block.service';
import { ContractEquipmentResolver } from './contract-equipment.resolver';
import { ContractErpMirrorService } from './contract-erp-mirror.service';
import {
    ContractSettingsService,
    DEFAULT_CONTRACT_EXPIRING_DAYS,
    DEFAULT_CONTRACT_MAX_TERM_MONTHS,
} from './contract-settings.service';
import { ContractReferenceService } from './contract-reference.service';
import { ContractMovementsPort } from './contract-movements.port';
import { CounterpartyErpDriftService } from './counterparty-erp-drift.service';
import { CounterpartyErpMirrorService } from './counterparty-erp-mirror.service';
import { CounterpartySnapshotService } from './counterparty-snapshot.service';
import { CounterpartyDeactivationPort } from './counterparty-deactivation.port';
import { CounterpartyStreamStateService } from './counterparty-stream-state.service';
import { CounterpartyVersionService } from './counterparty-version.service';
import { CounterpartyContactErp } from './entities/counterparty-contact-erp.entity';
import { CounterpartyGroupErp } from './entities/counterparty-group-erp.entity';
import { PointOfSaleTypeErp } from './entities/point-of-sale-type-erp.entity';
import { TradingPointChange } from './entities/trading-point-change.entity';
import { CounterpartyTeamMember } from './entities/counterparty-team-member.entity';
import { Contract } from './entities/contract.entity';
import { ContractAmendment } from './entities/contract-amendment.entity';
import { ContractCommitment } from './entities/contract-commitment.entity';
import { ContractService } from './contract.service';
import { CreditLimitCheckService } from './credit-limit-check.service';
import { CreditLimitRecomputeService } from './credit-limit-recompute.service';
import {
    CustomerCounterpartyResolver,
    CounterpartyResolver,
    CounterpartyCreditResolver,
    CounterpartyPriceTypeResolver,
    CounterpartyChosenContactResolver,
    CounterpartyCustomerLinkResolver,
} from './counterparty.resolver';
import { CustomerPortalActiveResolver } from './customer-portal-active.resolver';
import {
    CounterpartyTeamFieldResolver,
    CounterpartyTeamMutationResolver,
} from './counterparty-team.resolver';
import { CounterpartyBranchOverrideResolver } from './counterparty-branch-override.resolver';
import { CounterpartyBranchOverrideService } from './counterparty-branch-override.service';
import { CounterpartyManagerAssignmentService } from './counterparty-manager-assignment.service';
import { CounterpartyTeamService } from './counterparty-team.service';
import {
    CustomerTradingPointResolver,
    CounterpartyTradingPointResolver,
    TradingPointResolver,
    TradingPointAdminResolver,
    CustomerTradingPointsQueryResolver,
    CustomerTradingPointsMutationResolver,
} from './trading-point.resolver';
import { CreditTermResolver } from './credit-term.resolver';
import { CounterpartyService } from './counterparty.service';
import { CounterpartySuggestService } from './counterparty-suggest.service';
import { TradingPointSuggestService } from './trading-point-suggest.service';
import { deliverySiteAdminSchema, deliverySiteShopSchema } from './delivery-site.schema';
import { DeliverySitesAdminResolver, MyDeliverySitesResolver } from './delivery-site.resolver';
import { PartnerSiteService } from './partner-site.service';
import { TradingPointService } from './trading-point.service';
import { TradingPointContactFactsService } from './trading-point-contact-facts.service';
import { TradingPointChangeAdminResolver } from './trading-point-change.resolver';
import { TradingPointChangeService } from './trading-point-change.service';
import { TradingPointDecisionService } from './trading-point-decision.service';
import { TradingPointCustomerService } from './trading-point-customer.service';
import { TradingPointVersionService } from './trading-point-version.service';
import { TradingPointLocationReportService } from './trading-point-location-report.service';
import { CreditTermApplyService } from './credit-term-apply.service';
import { CreditTermRequestPort } from './credit-term-request.port';
import { CreditTermSeedService } from './credit-term-seed.service';
import { CreditTermRequest } from './entities/credit-term-request.entity';
import { CreditTermRequestListService } from './credit-term-request-list.service';
import { CreditTermService } from './credit-term.service';
import { EntityVersionScopeRegistrar } from './entity-version-scope.registrar';
import { AdministratorLinkedListener } from './administrator-linked.listener';
import { AdministratorContactsListener } from './administrator-contacts.listener';
import { CounterpartyPortalAccessService } from './counterparty-portal-access.service';
import { CounterpartyPortalRestoreService } from './counterparty-portal-restore.service';
import { CounterpartyManagerReassignExecutor } from './counterparty-manager-reassign.executor';
import { CounterpartyManagerRemoveExecutor } from './counterparty-manager-remove.executor';
import { CounterpartyPasswordResetExecutor } from './counterparty-password-reset.executor';
import { CounterpartyPortalAccessExecutor } from './counterparty-portal-access.executor';
import { BulkOperationsPlugin } from '@mivend/plugin-bulk-operations';
import {
    CounterpartyPortalAccessFieldResolver,
    CounterpartyPortalAccessMutationResolver,
} from './counterparty-portal-access.resolver';
import gql from 'graphql-tag';
import { adminApiSchema } from './counterparty.schema';
import { visibilityBundle } from './visibility/visibility.bundle';
import { visibilitySchema } from './visibility/visibility.schema';
import { shopApiSchema } from './trading-point.schema';
import { myContractsSchema } from './my-contracts.schema';
import { MyContractsResolver } from './my-contracts.resolver';
import { ContractFile } from './entities/contract-file.entity';
import { RequiredSignedDocument } from './entities/required-signed-document.entity';
import { SignedDocumentAttachGuard } from './signed-documents/signed-document-attach.guard';
import { SignedDocumentCheck } from './signed-documents/signed-document.check';
import { SignedDocumentService } from './signed-documents/signed-document.service';
import { SignedDocumentSubjectRegistry } from './signed-documents/signed-document-subject.registry';
import { ContractFileController } from './contract-file/contract-file.controller';
import { ContractFileReadService } from './contract-file/contract-file-read.service';
import { ContractFileService } from './contract-file/contract-file.service';
import { ContractFileConfirmService } from './contract-file/contract-file-confirm.service';
import { ContractFileStorageService } from './contract-file/contract-file-storage.service';
import { ContractStreamFileService } from './contract-file/contract-stream-file.service';
import { createObjectStore, OBJECT_STORE } from 'shared';
import {
    ContractFileAdminResolver,
    ContractFileShopResolver,
} from './contract-file/contract-file.resolver';
import {
    contractFileAdminSchema,
    contractFileShopSchema,
} from './contract-file/contract-file.schema';
import { AddressSuggestResolver } from './address-suggest.resolver';
import { AdminGeoResolver } from './geo/admin-geo.resolver';
import { GeoResolver } from './geo/geo.resolver';
import { geoSchema } from './geo/geo.schema';
import { GeoService } from './geo/geo.service';
import { AddressSuggestService } from './address-suggest.service';
import { ScopedCustomerResolver } from './scoped-customer.resolver';

const shopResolvers = [
    ContractFileShopResolver,
    MyContractsResolver,
    CustomerCounterpartyResolver,
    CustomerTradingPointResolver,
    CounterpartyTradingPointResolver,
    TradingPointResolver,
    CustomerTradingPointsQueryResolver,
    CustomerTradingPointsMutationResolver,
    AddressSuggestResolver,
    GeoResolver,
];

const adminResolvers = [
    ContractFileAdminResolver,
    ContractEditResolver,
    ContractRenewalResolver,
    ContractRegisterResolver,
    ContractEquipmentResolver,
    ContractCommitmentResolver,
    CustomerPortalActiveResolver,
    CounterpartyBranchOverrideResolver,
    CounterpartyPriceTypeResolver,
    CustomerCounterpartyResolver,
    CustomerTradingPointResolver,
    CounterpartyTradingPointResolver,
    TradingPointResolver,
    CounterpartyResolver,
    CounterpartyCreditResolver,
    CounterpartyChosenContactResolver,
    CounterpartyCardResolver,
    CounterpartyLastOrderResolver,
    CounterpartyCustomerLinkResolver,
    TradingPointAdminResolver,
    TradingPointChangeAdminResolver,
    AdminGeoResolver,
    CreditTermResolver,
    CounterpartyTeamFieldResolver,
    CounterpartyTeamMutationResolver,
    CounterpartyPortalAccessFieldResolver,
    CounterpartyPortalAccessMutationResolver,
    ScopedCustomerResolver,
    PowerOfAttorneyListResolver,
    ...visibilityBundle.resolvers,
];

@VendurePlugin({
    imports: [
        StaffSearchPlugin,
        PluginCommonModule,
        CustomerPricingPlugin,
        AccessControlPlugin,
        BulkOperationsPlugin,
        ChecksPlugin,
        VersioningPlugin,
        SessionManagementPlugin,
        NumberingPlugin,
    ],
    entities: [
        Counterparty,
        TradingPoint,
        TradingPointErp,
        CounterpartyErp,
        CounterpartyContactErp,
        CounterpartyGroupErp,
        PointOfSaleTypeErp,
        TradingPointChange,
        ContactPerson,
        ContactPoint,
        ContactRole,
        CounterpartyContactPoint,
        CounterpartySite,
        TradingPointContactPoint,
        ContactPersonContactPoint,
        AdministratorContactPoint,
        OrganizationContactPoint,
        CounterpartyContactPerson,
        CounterpartyTeamMember,
        Contract,
        ContractAmendment,
        ContractCommitment,
        ContractErp,
        ContractTypeSetting,
        ContractFile,
        RequiredSignedDocument,
        ContractPowerOfAttorneyErp,
        CreditTermRequest,
    ],
    controllers: [ContractFileController],
    shopApiExtensions: {
        schema: gql`
            ${shopApiSchema}
            ${deliverySiteShopSchema}
            ${myContractsSchema}
            ${contractFileShopSchema}
            ${geoSchema}
            ${creditWarningShopSchema}
        `,
        resolvers: [...shopResolvers, MyDeliverySitesResolver, CreditWarningShopResolver],
    },
    adminApiExtensions: {
        schema: gql`
            ${adminApiSchema}
            ${deliverySiteAdminSchema}
            ${visibilitySchema}
            ${powerOfAttorneyListSchema}
            ${contractFileAdminSchema}
            ${contractEditSchema}
            ${contractRenewalSchema}
            ${contractRegisterSchema}
            ${contractCommitmentSchema}
            ${geoSchema}
            ${creditWarningAdminSchema}
        `,
        resolvers: [...adminResolvers, DeliverySitesAdminResolver, CreditWarningAdminResolver],
    },
    providers: [
        CreditWarningService,
        CounterpartySearchProvider,
        ...visibilityBundle.providers,
        CounterpartyPortalAccessExecutor,
        CounterpartyPasswordResetExecutor,
        CounterpartyManagerReassignExecutor,
        CounterpartyManagerRemoveExecutor,
        ContractRenewalExecutor,
        CounterpartyService,
        CounterpartyErpDriftService,
        CounterpartyErpMirrorService,
        CounterpartySnapshotService,
        CounterpartyStreamStateService,
        CounterpartyDeactivationPort,
        CounterpartyVersionService,
        CounterpartyBatchLoaders,
        ErpIdLookupService,
        ContactPointService,
        ErpContactPersonService,
        CounterpartyConsumer,
        TradingPointService,
        PartnerSiteService,
        TradingPointContactFactsService,
        TradingPointChangeService,
        TradingPointDecisionService,
        TradingPointVersionService,
        TradingPointCustomerService,
        TradingPointLocationReportService,
        AddressSuggestService,
        CounterpartySuggestService,
        TradingPointSuggestService,
        GeoService,
        TradingPointConsumer,
        CreditTermService,
        CreditTermRequestListService,
        CreditTermApplyService,
        CreditTermRequestPort,
        ContractConsumptionPort,
        CounterpartyTurnoverPort,
        CounterpartyMarginPort,
        PartnerCommitmentFactPort,
        CreditTermSeedService,
        CounterpartyTeamService,
        CounterpartyManagerAssignmentService,
        CounterpartyBranchOverrideService,
        AdministratorLinkedListener,
        AdministratorContactsListener,
        EntityVersionScopeRegistrar,
        PortalPartnerGate,
        CounterpartyPortalAccessService,
        CounterpartyPortalRestoreService,
        ContractService,
        ContractEditService,
        ContractEquipmentBlockService,
        ContractAmendmentService,
        ContractRenewalService,
        ContractCommitmentService,
        ContractCommitmentReadService,
        ContractCommitmentConsumptionService,
        ContractConsumptionPort,
        CounterpartyTurnoverPort,
        CounterpartyMarginPort,
        ContractExpiringListService,
        ContractRegisterService,
        ContractSettingsService,
        ContractReferenceService,
        ContractErpMirrorService,
        ContractMovementsPort,
        ContractDependentRegistry,
        ContractCloserService,
        ContractAutoRenewService,
        { provide: OBJECT_STORE, useFactory: () => createObjectStore() },
        ContractFileStorageService,
        SignedDocumentService,
        SignedDocumentSubjectRegistry,
        SignedDocumentAttachGuard,
        SignedDocumentCheck,
        ContractFileService,
        ContractFileConfirmService,
        ContractFileReadService,
        ContractStreamFileService,
        PowerOfAttorneyErpService,
        PowerOfAttorneyListService,
        CreditLimitCheckService,
        CreditLimitRecomputeService,
    ],
    exports: [
        ContractFileConfirmService,
        ContractFileReadService,
        ContractFileService,
        CounterpartySearchProvider,
        CounterpartyService,
        CreditTermApplyService,
        CreditTermRequestPort,
        CreditTermSeedService,
        PortalPartnerGate,
        CounterpartyPortalAccessService,
        CounterpartyErpDriftService,
        CounterpartyErpMirrorService,
        CounterpartySnapshotService,
        CounterpartyStreamStateService,
        CounterpartyDeactivationPort,
        CounterpartyVersionService,
        ContactPointService,
        ContractCommitmentConsumptionService,
        ContractCommitmentService,
        ContractConsumptionPort,
        CounterpartyTurnoverPort,
        CounterpartyMarginPort,
        PartnerCommitmentFactPort,
        ErpContactPersonService,
        ErpIdLookupService,
        TradingPointService,
        PartnerSiteService,
        TradingPointContactFactsService,
        TradingPointChangeService,
        TradingPointDecisionService,
        TradingPointVersionService,
        TradingPointCustomerService,
        TradingPointLocationReportService,
        ContractService,
        ContractStreamFileService,
        ContractEditService,
        ContractEquipmentBlockService,
        ContractMovementsPort,
        ContractDependentRegistry,
        ContractCloserService,
        ContractSettingsService,
        SignedDocumentService,
        SignedDocumentSubjectRegistry,
        PowerOfAttorneyErpService,
        PowerOfAttorneyListService,
        CreditLimitCheckService,
        CreditLimitRecomputeService,
        CreditWarningService,
    ],
    configuration: (config: RuntimeVendureConfig) => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createContractAutoRenewTask(CounterpartyPlugin.options),
            createContractCloserTask(CounterpartyPlugin.options),
        ];
        const subscribers = config.dbConnectionOptions.subscribers;
        config.dbConnectionOptions = {
            ...config.dbConnectionOptions,
            subscribers: [
                ...(Array.isArray(subscribers) ? subscribers : []),
                TradingPointNumberSubscriber,
            ],
        };
        config.customFields.GlobalSettings = [
            ...(config.customFields.GlobalSettings ?? []),
            {
                name: 'creditWarningPercent',
                type: 'int' as const,
                nullable: true,
                public: false,
                defaultValue: DEFAULT_CREDIT_WARNING_PERCENT,
                min: 1,
                max: 100,
                label: [{ languageCode: LanguageCode.en, value: 'Credit limit warning from (%)' }],
            },
            {
                name: 'contractMaxTermMonths',
                type: 'int' as const,
                nullable: true,
                public: false,
                defaultValue: DEFAULT_CONTRACT_MAX_TERM_MONTHS,
                min: 1,
                label: [{ languageCode: LanguageCode.en, value: 'Maximum contract term (months)' }],
            },
            {
                name: 'contractExpiringDays',
                type: 'int' as const,
                nullable: true,
                public: false,
                defaultValue: DEFAULT_CONTRACT_EXPIRING_DAYS,
                min: 0,
                label: [{ languageCode: LanguageCode.en, value: 'Contract expiring from (days)' }],
            },
            {
                name: 'contractReminderDays',
                type: 'int' as const,
                list: true,
                nullable: true,
                public: false,
                min: 1,
                label: [
                    { languageCode: LanguageCode.en, value: 'Contract reminders (days before)' },
                ],
            },
        ];
        config.customFields.Customer = [
            ...(config.customFields.Customer ?? []),
            {
                name: 'counterpartyId',
                type: 'string' as const,
                readonly: true,
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'Counterparty ID' }],
            },
            {
                name: 'portalRole',
                type: 'string' as const,
                readonly: true,
                nullable: true,
                defaultValue: 'buyer',
                label: [{ languageCode: LanguageCode.en, value: 'Portal role' }],
            },
            {
                name: 'preferredTradingPointId',
                type: 'string' as const,
                readonly: true,
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'Preferred trading point ID' }],
            },
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class CounterpartyPlugin {
    static options: CounterpartyPluginOptions = { instanceType: 'branch' };

    static init(options: CounterpartyPluginOptions): typeof CounterpartyPlugin {
        this.options = options;
        return CounterpartyPlugin;
    }
}
