import { ContractLimitReconcileService } from './limit-reconcile/contract-limit-reconcile.service';
import { createLimitReconcileTask } from './limit-reconcile/contract-limit-reconcile.task';
import { InitialLimitsReportService } from './initial-limits/initial-limits-report.service';
import { InitialLimitsApplyService } from './initial-limits/initial-limits-apply.service';
import { InitialLimitsPlanService } from './initial-limits/initial-limits-plan.service';
import { LimitChangeContractDependent } from './limit-change/limit-change-contract-dependent';
import { concatAST } from 'graphql';
import { PluginCommonModule, VendurePlugin, type RuntimeVendureConfig } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { ChecksPlugin } from '@mivend/plugin-checks';
import { AnalyticsPlugin } from '@mivend/plugin-analytics';
import { CommitmentTrackingPlugin } from '@mivend/plugin-commitment-tracking';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { StaffSearchPlugin } from '@mivend/plugin-staff-search';

import { partnerCreditChangeApiExtensions } from './api/partner-credit-change.schema';
import { contractLimitChangeApiExtensions } from './api/contract-limit-change.schema';
import { partnerStructureApiExtensions } from './api/partner-structure.schema';
import { partnerPopulationApiExtensions } from './api/partner-population.schema';
import { SettlementPlugin } from '@mivend/plugin-settlement';
import { PartnerFinanceResolver } from './partner-finance.resolver';
import { PartnerFinanceService } from './partner-finance.service';
import { PartnerCommitmentSummaryResolver } from './partner-commitment-summary.resolver';
import { PartnerCommitmentSummaryService } from './partner-commitment-summary.service';
import { TopPartnersResolver } from './top-partners/top-partners.resolver';
import { TopPartnersService } from './top-partners/top-partners.service';
import { topPartnersApiExtensions } from './api/top-partners.schema';
import { PartnerSalesDynamicsResolver } from './partner-sales-dynamics.resolver';
import { PartnerSalesDynamicsService } from './partner-sales-dynamics.service';
import { partnerSalesDynamicsApiExtensions } from './api/partner-sales-dynamics.schema';
import { PartnerCandidateService } from './partner-candidate.service';
import { CounterpartyPartnerLookupService } from './counterparty-partner-lookup.service';
import { partnerSitesApiExtensions } from './api/partner-sites.schema';
import { partnerPortalUsersApiExtensions } from './api/partner-portal-users.schema';
import { partnerSyncSettingsApiExtensions } from './api/partner-sync-settings.schema';
import { partnerFinanceApiExtensions } from './api/partner-finance.schema';
import { partnerCommitmentSummaryApiExtensions } from './api/partner-commitment-summary.schema';
import { partnersApiExtensions } from './api/partners.schema';
import { partnerCommitmentApiExtensions } from './api/partner-commitment.schema';
import { PartnerCommitmentAccessService } from './commitment/partner-commitment-access.service';
import { PartnerCommitmentFactService } from './commitment/partner-commitment-fact.service';
import { PartnerCommitmentMaterializeService } from './commitment/partner-commitment-materialize.service';
import { PartnerCommitmentReadService } from './commitment/partner-commitment-read.service';
import { PartnerCommitmentScopeService } from './commitment/partner-commitment-scope.service';
import { PartnerCommitmentStoreService } from './commitment/partner-commitment-store.service';
import { PartnerCommitmentTransferService } from './commitment/partner-commitment-transfer.service';
import { PartnerCommitmentTreeService } from './commitment/partner-commitment-tree.service';
import { PartnerCommitmentWarningService } from './commitment/partner-commitment-warning.service';
import { PartnerCommitmentResolver } from './commitment/partner-commitment.resolver';
import { PartnerCommitmentService } from './commitment/partner-commitment.service';
import { PartnerCommitment } from './entities/partner-commitment.entity';
import { PartnerCommitmentPart } from './entities/partner-commitment-part.entity';
import { partnerOwnerApiExtensions } from './api/partner-owner.schema';
import { PartnerOwnerAssignment } from './entities/partner-owner-assignment.entity';
import { StaffPosition } from './entities/staff-position.entity';
import { StaffPositionHolder } from './entities/staff-position-holder.entity';
import { PartnerOwnerLookupService } from './owner/partner-owner-lookup.service';
import { PartnerOwnerReadService } from './owner/partner-owner-read.service';
import { PartnerOwnerResolver } from './owner/partner-owner.resolver';
import { PartnerOwnerService } from './owner/partner-owner.service';
import { StaffPositionService } from './owner/staff-position.service';
import { partnerLifecycleApiExtensions } from './api/partner-lifecycle.schema';
import { LifecycleApplyService } from './lifecycle/lifecycle-apply.service';
import { LifecycleFactsService } from './lifecycle/lifecycle-facts.service';
import { LifecycleMethodService } from './lifecycle/lifecycle-method.service';
import { LifecycleReadService } from './lifecycle/lifecycle-read.service';
import { LifecycleRecordService } from './lifecycle/lifecycle-record.service';
import { LifecycleRefreshService } from './lifecycle/lifecycle-refresh.service';
import {
    createLifecycleRefreshTask,
    type PartnerLifecycleOptions,
} from './lifecycle/lifecycle-refresh.scheduled-task';
import { LifecycleResolver } from './lifecycle/lifecycle.resolver';
import { ContractLimitChangeRequest } from './entities/contract-limit-change-request.entity';
import { ContractLimitChangeTarget } from './entities/contract-limit-change-target.entity';
import { ContractLimitReconcileLog } from './entities/contract-limit-reconcile-log.entity';
import { Partner } from './entities/partner.entity';
import { PartnerCreditChangeRequest } from './entities/partner-credit-change-request.entity';
import { PartnerCounterparty } from './entities/partner-counterparty.entity';
import { PartnerSite } from './entities/partner-site.entity';
import { PartnerStructureLog } from './entities/partner-structure-log.entity';
import { PartnerLifecycleMethod } from './lifecycle/entities/partner-lifecycle-method.entity';
import { PartnerLifecycleReason } from './lifecycle/entities/partner-lifecycle-reason.entity';
import { PartnerLifecycleRecord } from './lifecycle/entities/partner-lifecycle-record.entity';
import { PartnerLifecycleState } from './lifecycle/entities/partner-lifecycle-state.entity';
import { PartnerLifecycleTransition } from './lifecycle/entities/partner-lifecycle-transition.entity';
import { ContractLimitApplyService } from './limit-change/contract-limit-apply.service';
import { ContractLimitChangeListService } from './limit-change/contract-limit-change-list.service';
import { ContractLimitChangeResolver } from './limit-change/contract-limit-change.resolver';
import { ContractLimitChangeService } from './limit-change/contract-limit-change.service';
import { ContractLimitRequestPort } from './limit-change/contract-limit-request.port';
import { ContractLimitStateService } from './limit-change/contract-limit-state.service';
import { ContractLimitUpperLevelsService } from './limit-change/contract-limit-upper-levels.service';
import { PartnerCreditApplyService } from './credit-change/partner-credit-apply.service';
import { PartnerCreditChangeListService } from './credit-change/partner-credit-change-list.service';
import { PartnerCreditChangeResolver } from './credit-change/partner-credit-change.resolver';
import { PartnerCreditChangeService } from './credit-change/partner-credit-change.service';
import { PartnerCreditRequestPort } from './credit-change/partner-credit-request.port';
import { PartnerCreditLevelsService } from './credit-change/partner-credit-levels.service';
import { PartnerCreditStateService } from './credit-change/partner-credit-state.service';
import { PartnerCreditBackfillService } from './partner-credit-backfill.service';
import { PartnerCreditInitService } from './partner-credit-init.service';
import { PartnerCreditRecomputeService } from './partner-credit-recompute.service';
import { ReportPartnerAdapter } from './report-partner.adapter';
import { PartnerLinkService } from './partner-link.service';
import { PartnerDeactivationService } from './empty/partner-deactivation.service';
import { PartnerEmptyPort } from './empty/partner-empty.port';
import { PartnerEmptySweepService } from './empty/partner-empty-sweep.service';
import { PartnerSweepGuardService } from './sweep/partner-sweep-guard.service';
import { PartnerSweepsRunService } from './sweep/partner-sweeps-run.service';
import { PartnerInactiveLinksService } from './partner-inactive-links.service';
import { PartnerInactiveLinksSweepService } from './partner-inactive-links-sweep.service';
import { PartnerMembershipPort } from './partner-membership.port';
import { PartnerSiteLinkService } from './partner-site-link.service';
import { PartnerSiteMoveService } from './partner-site-move.service';
import { PartnerSiteReadService } from './partner-site-read.service';
import { PartnerSiteRegistryService } from './partner-site-registry.service';
import { PartnerSiteResolver } from './partner-site.resolver';
import { PartnerPopulationApplyService } from './partner-population-apply.service';
import { PartnerPopulationPreviewService } from './partner-population-preview.service';
import { PartnerPopulationReaderService } from './partner-population-reader.service';
import { PartnerPopulationResolver } from './partner-population.resolver';
import { PartnerPopulationRollbackService } from './partner-population-rollback.service';
import { PartnerPortalUsersResolver } from './partner-portal-users.resolver';
import { PartnerPortalUsersService } from './partner-portal-users.service';
import { PartnerReadService } from './partner-read.service';
import { PartnerScopeService } from './partner-scope.service';
import { PartnerSearchProvider } from './partner-search.provider';
import { PartnerStructureLogService } from './partner-structure-log.service';
import { PartnerPriceTypeService } from './partner-price-type.service';
import { PartnerStructureService } from './partner-structure.service';
import { PartnerStructureResolver } from './partner-structure.resolver';
import { PartnerTaxIdOverlapService } from './partner-tax-id-overlap.service';
import { PartnerDefectWorklistsResolver } from './partner-defect-worklists.resolver';
import { PartnerPortalUsersWorklistService } from './partner-portal-users-worklist.service';
import { PartnerSimilarNamesWorklistService } from './partner-similar-names-worklist.service';
import { PartnerUnmanagedWorklistService } from './partner-unmanaged-worklist.service';
import { partnerDefectWorklistsApiExtensions } from './api/partner-defect-worklists.schema';
import { PartnerEquipmentResolver } from './partner-equipment.resolver';
import { partnerEquipmentApiExtensions } from './api/partner-equipment.schema';
import { ContractDefectResolver } from './contract-defect.resolver';
import { ContractDefectListService } from './contract-defect-list.service';
import { contractDefectApiExtensions } from './api/contract-defect.schema';
import { PartnerCreditTermGapResolver } from './partner-credit-term-gap.resolver';
import { PartnerCreditTermGapWorklistService } from './partner-credit-term-gap-worklist.service';
import { partnerCreditTermGapApiExtensions } from './api/partner-credit-term-gap.schema';
import { PartnerNotReadyWorklistResolver } from './partner-not-ready-worklist.resolver';
import { PartnerNotReadyWorklistService } from './partner-not-ready-worklist.service';
import { partnerNotReadyWorklistApiExtensions } from './api/partner-not-ready-worklist.schema';
import { PartnerBranchlessWorklistResolver } from './partner-branchless-worklist.resolver';
import { PartnerBranchlessWorklistService } from './partner-branchless-worklist.service';
import { partnerBranchlessWorklistApiExtensions } from './api/partner-branchless-worklist.schema';
import { PartnerTaxIdWorklistResolver } from './partner-tax-id-worklist.resolver';
import { PartnerTaxIdWorklistService } from './partner-tax-id-worklist.service';
import { partnerTaxIdWorklistApiExtensions } from './api/partner-tax-id-worklist.schema';
import { PartnerWriteService } from './partner-write.service';
import { partnerRiskApiExtensions } from './api/partner-risk.schema';
import { PartnerBlock } from './risk/entities/partner-block.entity';
import { PartnerRiskEvent } from './risk/entities/partner-risk-event.entity';
import { PartnerRiskRule } from './risk/entities/partner-risk-rule.entity';
import { PartnerRiskState } from './risk/entities/partner-risk-state.entity';
import { PartnerBlockService } from './risk/partner-block.service';
import { PartnerBlockedCheckRegistrar } from './risk/partner-blocked-check.registrar';
import {
    PartnerBlockedOrderInterceptor,
    partnerBlockedOrderProcess,
} from './risk/partner-blocked-order';
import { PartnerRiskFiguresService } from './risk/partner-risk-figures.service';
import { PartnerRiskResolver } from './risk/partner-risk.resolver';
import { PartnerRiskRuleService } from './risk/partner-risk-rule.service';
import { createPartnerRiskTask } from './risk/partner-risk.scheduled-task';
import { PartnerRiskService } from './risk/partner-risk.service';
import { PartnerCreditResolver } from './partner-credit.resolver';
import { PartnerSyncSettingsResolver } from './partner-sync-settings.resolver';
import { PartnerSyncAdminService } from './sync/partner-sync-admin.service';
import { PartnersResolver } from './partners.resolver';
import { PortalPartnerSourceService } from './portal-partner-source.service';
import { PartnerComponentService } from './sync/partner-component.service';
import { PartnerEnsureService } from './sync/partner-ensure.service';
import {
    PartnerSyncSettingsService,
    partnerSyncCustomFields,
} from './sync/partner-sync-settings.service';
import { createPartnerSyncTask } from './sync/partner-sync.scheduled-task';
import { PartnerSyncService } from './sync/partner-sync.service';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        AnalyticsPlugin,
        ChecksPlugin,
        CommitmentTrackingPlugin,
        CounterpartyPlugin,
        NumberingPlugin,
        SettlementPlugin,
        StaffSearchPlugin,
    ],
    entities: [
        Partner,
        PartnerCounterparty,
        PartnerSite,
        PartnerStructureLog,
        PartnerOwnerAssignment,
        StaffPosition,
        PartnerLifecycleMethod,
        PartnerLifecycleReason,
        PartnerLifecycleState,
        PartnerLifecycleTransition,
        PartnerLifecycleRecord,
        StaffPositionHolder,
        ContractLimitChangeRequest,
        ContractLimitChangeTarget,
        ContractLimitReconcileLog,
        PartnerCreditChangeRequest,
        PartnerCommitment,
        PartnerCommitmentPart,
        PartnerRiskState,
        PartnerRiskEvent,
        PartnerRiskRule,
        PartnerBlock,
    ],
    providers: [
        LimitChangeContractDependent,
        PartnerScopeService,
        PartnerOwnerLookupService,
        PartnerOwnerReadService,
        PartnerOwnerService,
        StaffPositionService,
        PartnerReadService,
        CounterpartyPartnerLookupService,
        ReportPartnerAdapter,
        PartnerSearchProvider,
        PartnerCommitmentSummaryService,
        PartnerSalesDynamicsService,
        TopPartnersService,
        PartnerFinanceService,
        PartnerPortalUsersService,
        PartnerTaxIdOverlapService,
        PartnerTaxIdWorklistService,
        PartnerNotReadyWorklistService,
        PartnerBranchlessWorklistService,
        PartnerCreditTermGapWorklistService,
        ContractDefectListService,
        PartnerUnmanagedWorklistService,
        PartnerSimilarNamesWorklistService,
        PartnerPortalUsersWorklistService,
        PartnerWriteService,
        PartnerCandidateService,
        PartnerLinkService,
        PartnerMembershipPort,
        PartnerCreditInitService,
        InitialLimitsPlanService,
        InitialLimitsApplyService,
        InitialLimitsReportService,
        ContractLimitReconcileService,
        PartnerCreditBackfillService,
        PartnerCreditRecomputeService,
        PartnerInactiveLinksService,
        PartnerInactiveLinksSweepService,
        PartnerDeactivationService,
        PartnerEmptyPort,
        PartnerEmptySweepService,
        PartnerSweepGuardService,
        PartnerSweepsRunService,
        PartnerSiteLinkService,
        PartnerSiteMoveService,
        PartnerSiteReadService,
        PartnerSiteRegistryService,
        PartnerStructureService,
        PartnerStructureLogService,
        PartnerPriceTypeService,
        PartnerPopulationReaderService,
        PartnerPopulationPreviewService,
        PartnerPopulationApplyService,
        PartnerPopulationRollbackService,
        PartnerSyncSettingsService,
        PartnerSyncAdminService,
        PartnerComponentService,
        PartnerEnsureService,
        PartnerSyncService,
        ContractLimitStateService,
        ContractLimitUpperLevelsService,
        ContractLimitChangeService,
        ContractLimitChangeListService,
        ContractLimitApplyService,
        ContractLimitRequestPort,
        PartnerCreditStateService,
        PartnerCreditLevelsService,
        PartnerCreditChangeService,
        PartnerCreditChangeListService,
        PartnerCreditApplyService,
        PartnerCreditRequestPort,
        PortalPartnerSourceService,
        LifecycleMethodService,
        LifecycleFactsService,
        LifecycleApplyService,
        LifecycleRefreshService,
        LifecycleReadService,
        LifecycleRecordService,
        PartnerCommitmentAccessService,
        PartnerCommitmentScopeService,
        PartnerCommitmentTreeService,
        PartnerCommitmentStoreService,
        PartnerCommitmentMaterializeService,
        PartnerCommitmentService,
        PartnerCommitmentFactService,
        PartnerCommitmentReadService,
        PartnerCommitmentTransferService,
        PartnerCommitmentWarningService,
        PartnerRiskService,
        PartnerRiskRuleService,
        PartnerRiskFiguresService,
        PartnerBlockService,
        PartnerBlockedCheckRegistrar,
    ],
    exports: [
        PartnerReadService,
        PartnerCommitmentReadService,
        ContractLimitApplyService,
        ContractLimitRequestPort,
        CounterpartyPartnerLookupService,
        PartnerCreditApplyService,
        PartnerCreditRequestPort,
        PartnerEnsureService,
        PartnerMembershipPort,
        PartnerEmptyPort,
        PartnerDeactivationService,
        PartnerOwnerLookupService,
        PartnerScopeService,
        PartnerSyncSettingsService,
        StaffPositionService,
    ],
    configuration: (config: RuntimeVendureConfig): RuntimeVendureConfig => {
        config.customFields.GlobalSettings = [
            ...(config.customFields.GlobalSettings ?? []),
            ...partnerSyncCustomFields,
        ];
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createPartnerSyncTask(),
            createPartnerRiskTask(PartnersPlugin.options),
            createLifecycleRefreshTask(PartnersPlugin.options),
            createLimitReconcileTask({
                instanceType: PartnersPlugin.options.instanceType,
                enabled: PartnersPlugin.options.limitReconcileEnabled ?? false,
            }),
        ];
        config.orderOptions.process = [
            ...(config.orderOptions.process ?? []),
            partnerBlockedOrderProcess,
        ];
        config.orderOptions.orderInterceptors = [
            ...(config.orderOptions.orderInterceptors ?? []),
            new PartnerBlockedOrderInterceptor(),
        ];
        return config;
    },
    adminApiExtensions: {
        schema: concatAST([
            partnersApiExtensions,
            partnerOwnerApiExtensions,
            partnerStructureApiExtensions,
            partnerPopulationApiExtensions,
            contractLimitChangeApiExtensions,
            partnerCreditChangeApiExtensions,
            partnerSitesApiExtensions,
            partnerTaxIdWorklistApiExtensions,
            partnerNotReadyWorklistApiExtensions,
            partnerBranchlessWorklistApiExtensions,
            partnerCreditTermGapApiExtensions,
            contractDefectApiExtensions,
            partnerEquipmentApiExtensions,
            partnerDefectWorklistsApiExtensions,
            partnerPortalUsersApiExtensions,
            partnerSyncSettingsApiExtensions,
            partnerCommitmentSummaryApiExtensions,
            partnerSalesDynamicsApiExtensions,
            topPartnersApiExtensions,
            partnerFinanceApiExtensions,
            partnerLifecycleApiExtensions,
            partnerCommitmentApiExtensions,
            partnerRiskApiExtensions,
        ]),
        resolvers: [
            PartnersResolver,
            PartnerOwnerResolver,
            PartnerCreditResolver,
            PartnerPortalUsersResolver,
            PartnerStructureResolver,
            PartnerPopulationResolver,
            ContractLimitChangeResolver,
            PartnerCreditChangeResolver,
            PartnerSiteResolver,
            PartnerTaxIdWorklistResolver,
            PartnerNotReadyWorklistResolver,
            PartnerBranchlessWorklistResolver,
            PartnerCreditTermGapResolver,
            ContractDefectResolver,
            PartnerEquipmentResolver,
            PartnerSyncSettingsResolver,
            PartnerDefectWorklistsResolver,
            PartnerCommitmentSummaryResolver,
            PartnerSalesDynamicsResolver,
            TopPartnersResolver,
            PartnerFinanceResolver,
            LifecycleResolver,
            PartnerCommitmentResolver,
            PartnerRiskResolver,
        ],
    },
    compatibility: '>0.0.0',
})
export class PartnersPlugin {
    static options: PartnerLifecycleOptions = { instanceType: 'branch' };

    static init(options: PartnerLifecycleOptions): typeof PartnersPlugin {
        this.options = options;
        return PartnersPlugin;
    }
}
