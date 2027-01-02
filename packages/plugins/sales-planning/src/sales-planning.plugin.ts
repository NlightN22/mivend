import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AnalyticsPlugin } from '@mivend/plugin-analytics';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { PartnersPlugin } from '@mivend/plugin-partners';
import { TerritoriesPlugin } from '@mivend/plugin-territories';

import { adminApiExtensions } from './api/admin.schema';
import { PlanCoverageProductsService } from './coverage/plan-coverage-products.service';
import { PlanCoverageResolver } from './coverage/plan-coverage.resolver';
import { PlanCoverageService } from './coverage/plan-coverage.service';
import { PLANNING_MODEL_ENTITIES } from './entities/planning-model-entities';
import { CycleProfileService } from './cycle-profile.service';
import { CycleWindowFeedService } from './cycle-window-feed.service';
import { CycleWindowReadService } from './cycle-window-read.service';
import { CycleWindowResolver } from './cycle-window.resolver';
import { CycleWindowService } from './cycle-window.service';
import { SalesPartnerCycleProfile } from './entities/sales-partner-cycle-profile.entity';
import { SalesPartnerCycleWindow } from './entities/sales-partner-cycle-window.entity';
import { SalesPartnerCycleWindowMonth } from './entities/sales-partner-cycle-window-month.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { PlanningModelBootstrapService } from './planning-model/planning-model-bootstrap.service';
import { PlanningModelEditService } from './planning-model/planning-model-edit.service';
import { PlanningModelKindService } from './planning-model/planning-model-kind.service';
import { PlanningModelResolver } from './planning-model/planning-model.resolver';
import { PlanningModelService } from './planning-model/planning-model.service';
import { PartnerTotalPeopleService } from './totals/partner-total-people.service';
import { PartnerTotalScopeService } from './totals/partner-total-scope.service';
import { CompanyAssignmentResolver } from './assignment/company-assignment.resolver';
import { CompanyAssignmentService } from './assignment/company-assignment.service';
import { SalesPlanCompanyAssignment } from './entities/sales-plan-company-assignment.entity';
import { CompanyGapResolver } from './gap/company-gap.resolver';
import { CompanyGapService } from './gap/company-gap.service';
import { CompanyCountFactService } from './company-count-fact.service';
import { ManagerPerformanceResolver } from './manager-card/manager-performance.resolver';
import { ManagerPerformanceService } from './manager-card/manager-performance.service';
import { PlanFactDailyResolver } from './plan-fact-daily/plan-fact-daily.resolver';
import { PlanFactDailyService } from './plan-fact-daily/plan-fact-daily.service';
import { PartnerTotalResolver } from './totals/partner-total.resolver';
import { PartnerTotalService } from './totals/partner-total.service';
import { SalesPlanCancellation } from './entities/sales-plan-cancellation.entity';
import { PlanCancellationRequestPort } from './plan-cancellation-request.port';
import { SalesPlanCancellationDecisionService } from './sales-plan-cancellation-decision.service';
import { SalesPlanCancellationResolver } from './sales-plan-cancellation.resolver';
import { SalesPlanCancellationService } from './sales-plan-cancellation.service';
import { SalesPlanAllocation } from './entities/sales-plan-allocation.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesPlanPart } from './entities/sales-plan-part.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlanVersionRange } from './entities/sales-plan-version-range.entity';
import { SalesPlanVersionRule } from './entities/sales-plan-version-rule.entity';
import { PlanRangeFreezeService } from './plan-range-freeze.service';
import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { SalesSliceSetMember } from './entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from './entities/sales-slice-set-rule.entity';
import { SalesPlanningSliceRuleResolver } from './sales-planning-slice-rule.resolver';
import { SliceRuleService } from './slice-rule.service';
import { PlanPartRequestPort } from './plan-part-request.port';
import { SalesPlanPartDecisionService } from './sales-plan-part-decision.service';
import { AllocationHistoryService } from './allocation-history.service';
import { AllocationReserveService } from './allocation-reserve.service';
import { SalesPlanAllocationResolver } from './sales-plan-allocation.resolver';
import { SalesPlanAllocationService } from './sales-plan-allocation.service';
import { SalesPlanPartService } from './sales-plan-part.service';
import { SalesPlanPartnerAccessService } from './sales-plan-partner-access.service';
import { PartnerLinksService } from './partner-links.service';
import { CompanyDirectoryService } from './company-directory.service';
import { CompanyFactService } from './company-fact.service';
import { CompanyPlanCreateService } from './company-plan-create.service';
import { SalesPlanSubjectsService } from './sales-plan-subjects.service';
import { SalesPlanDepartmentsService } from './sales-plan-departments.service';
import { SalesPlanLineWriterService } from './sales-plan-line-writer.service';
import { CountFactService } from './count-fact.service';
import { WeightFactService } from './weight-fact.service';
import { CompanyGrossProfitFactService } from './company-gross-profit-fact.service';
import { CompanyWeightFactService } from './company-weight-fact.service';
import { DistributionDirectoryService } from './distribution-directory.service';
import { DistributionFactService } from './distribution-fact.service';
import { DistributionPlanCreateService } from './distribution-plan-create.service';
import { CountFactMembersService } from './count-fact-members.service';
import { CountSplitNamesService } from './count-split-names.service';
import { CountSplitResolver } from './count-split.resolver';
import { CountSplitService } from './count-split.service';
import { KpiFactSourceService } from './kpi-fact-source.service';
import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { SalesPlanRangeDismissService } from './sales-plan-range-dismiss.service';
import { SalesPlanRangeDismissal } from './entities/sales-plan-range-dismissal.entity';
import { SalesPlanRangeResolver } from './sales-plan-range.resolver';
import { SalesPlanChangeResolver } from './sales-plan-change.resolver';
import { SalesPlanTransferReviewService } from './sales-plan-transfer-review.service';
import { SalesPlanRangeSuggestionService } from './sales-plan-range-suggestion.service';
import { TerritoryRangeConditionsService } from './territory-range-conditions.service';
import { TerritoryRangeRowsService } from './territory-range-rows.service';
import { SalesPlanVersionKpisService } from './sales-plan-version-kpis.service';
import { SalesPlanKpiFreezeService } from './sales-plan-kpi-freeze.service';
import { SalesPlanTerritoryService } from './sales-plan-territory.service';
import { SalesPlanKpiService } from './sales-plan-kpi.service';
import { SliceMemberService } from './slice-member.service';
import { SalesSliceSetApproval } from './entities/sales-slice-set-approval.entity';
import { SliceSetApprovalDecisionService } from './slice-set-approval-decision.service';
import { SliceSetApprovalRequestPort } from './slice-set-approval-request.port';
import { SliceSetApprovalService } from './slice-set-approval.service';
import { SliceSetService } from './slice-set.service';
import { SliceSubjectSourcesService } from './slice-subject-sources.service';
import { SalesPlanFrozenPartnersService } from './sales-plan-frozen-partners.service';
import { SalesPlanFrozenPairsService } from './sales-plan-frozen-pairs.service';
import { SalesPlanFrozenScopeService } from './sales-plan-frozen-scope.service';
import { SalesPlanFrozenResolver } from './sales-plan-frozen.resolver';
import { GrossProfitFactService } from './gross-profit-fact.service';
import { SalesPlanFactService } from './sales-plan-fact.service';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanNamesService } from './sales-plan-names.service';
import { SalesPlanPartVisibilityService } from './sales-plan-part-visibility.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService } from './sales-plan-scope.service';
import { SalesPlanWriteService } from './sales-plan-write.service';
import { SalesPlanService } from './sales-plan.service';
import { SalesPlanningKpiResolver } from './sales-planning-kpi.resolver';
import { SalesPlanningResolver } from './sales-planning.resolver';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        NumberingPlugin,
        AccessControlPlugin,
        AnalyticsPlugin,
        CounterpartyPlugin,
        PartnersPlugin,
        TerritoriesPlugin,
    ],
    entities: [
        ...PLANNING_MODEL_ENTITIES,
        SalesPlan,
        SalesPlanVersion,
        SalesPlanVersionRange,
        SalesPlanVersionRule,
        SalesPlanLine,
        SalesPlanMetric,
        SalesPlanPart,
        SalesPlanAllocation,
        SalesPlanCompanyAssignment,
        SalesPlanCancellation,
        SalesPlanRangeDismissal,
        SalesPartnerCycleWindow,
        SalesPartnerCycleWindowMonth,
        SalesPartnerCycleProfile,
        SalesSliceSet,
        SalesSliceSetApproval,
        SalesSliceSetMember,
        SalesSliceSetRule,
    ],
    providers: [
        CycleWindowService,
        CycleWindowReadService,
        CycleWindowFeedService,
        CycleProfileService,
        PlanningModelService,
        PlanningModelEditService,
        PlanningModelKindService,
        PlanningModelBootstrapService,
        SalesPlanService,
        SalesPlanLifecycleService,
        SalesPlanScopeService,
        SalesPlanNamesService,
        SalesPlanReadService,
        SalesPlanPartVisibilityService,
        SalesPlanLinesService,
        SalesPlanWriteService,
        SalesPlanFactService,
        GrossProfitFactService,
        SalesPlanFrozenScopeService,
        PlanCoverageService,
        PlanCoverageProductsService,
        PartnerTotalScopeService,
        PartnerTotalPeopleService,
        PartnerTotalService,
        CompanyGapService,
        CompanyCountFactService,
        CompanyAssignmentService,
        ManagerPerformanceService,
        PlanFactDailyService,
        SalesPlanFrozenPartnersService,
        SalesPlanFrozenPairsService,
        KpiFactSourceService,
        CountFactService,
        WeightFactService,
        CompanyWeightFactService,
        CompanyGrossProfitFactService,
        DistributionDirectoryService,
        DistributionFactService,
        DistributionPlanCreateService,
        CountFactMembersService,
        CountSplitService,
        CountSplitNamesService,
        TerritoryRangeRowsService,
        TerritoryRangeConditionsService,
        PlanRangeFreezeService,
        SalesPlanRangeAckService,
        SalesPlanRangeDismissService,
        SalesPlanTransferReviewService,
        SalesPlanRangeSuggestionService,
        SalesPlanKpiService,
        SalesPlanKpiFreezeService,
        SalesPlanTerritoryService,
        SalesPlanVersionKpisService,
        SliceSetService,
        SliceSetApprovalService,
        SliceSetApprovalDecisionService,
        SliceSetApprovalRequestPort,
        SliceMemberService,
        SliceRuleService,
        SliceSubjectSourcesService,
        SalesPlanLineWriterService,
        SalesPlanDepartmentsService,
        SalesPlanSubjectsService,
        CompanyDirectoryService,
        CompanyFactService,
        CompanyPlanCreateService,
        SalesPlanPartService,
        SalesPlanPartDecisionService,
        PlanPartRequestPort,
        AllocationHistoryService,
        AllocationReserveService,
        SalesPlanAllocationService,
        SalesPlanPartnerAccessService,
        PartnerLinksService,
        SalesPlanCancellationService,
        SalesPlanCancellationDecisionService,
        PlanCancellationRequestPort,
    ],
    exports: [
        SalesPlanService,
        SalesPlanLifecycleService,
        SalesPlanReadService,
        SalesPlanPartVisibilityService,
        SalesPlanPartService,
        SalesPlanPartDecisionService,
        PlanPartRequestPort,
        SalesPlanRangeAckService,
        SalesPlanTransferReviewService,
        SalesPlanCancellationDecisionService,
        PlanCancellationRequestPort,
        SliceSetApprovalDecisionService,
        SliceSetApprovalRequestPort,
        SliceSubjectSourcesService,
    ],
    adminApiExtensions: {
        schema: adminApiExtensions,
        resolvers: [
            PlanningModelResolver,
            SalesPlanningResolver,
            SalesPlanAllocationResolver,
            SalesPlanningKpiResolver,
            CountSplitResolver,
            SalesPlanningSliceRuleResolver,
            SalesPlanRangeResolver,
            SalesPlanChangeResolver,
            SalesPlanCancellationResolver,
            PlanCoverageResolver,
            PartnerTotalResolver,
            CompanyGapResolver,
            CompanyAssignmentResolver,
            ManagerPerformanceResolver,
            PlanFactDailyResolver,
            SalesPlanFrozenResolver,
            CycleWindowResolver,
        ],
    },
    compatibility: '>0.0.0',
})
export class SalesPlanningPlugin {}
