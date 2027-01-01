import { concatAST } from 'graphql';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import type { RuntimeVendureConfig } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { AnalyticsPlugin } from '@mivend/plugin-analytics';
import { ChangeJournalPlugin } from '@mivend/plugin-change-journal';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NotificationPlugin, registerNotificationTypes } from '@mivend/plugin-notification';
import { NumberingPlugin } from '@mivend/plugin-numbering';
import { PartnersPlugin } from '@mivend/plugin-partners';
import { VersioningPlugin } from '@mivend/plugin-versioning';

import { AdministratorDirectory } from './administrator-directory';
import { territoriesApiExtensions } from './api/territories.schema';
import { staffPositionSchema } from './api/positions.schema';
import { PositionAccessService } from './positions/position-access.service';
import { StaffPositionReadService } from './positions/staff-position-read.service';
import { StaffPositionResolver } from './positions/staff-position.resolver';
import { StaffPositionWriteService } from './positions/staff-position-write.service';
import { productControlSchema } from './api/product-control.schema';
import { territoryProductSchema } from './api/product.schema';
import { territoryTransferSchema } from './api/transfer.schema';
import { territoryViolationSchema } from './api/violation.schema';
import { gapReportSchema } from './api/gap-report.schema';
import { GapReportResolver } from './gaps/gap-report.resolver';
import { GapReportService } from './gaps/gap-report.service';
import { territoryRangeGainSchema } from './api/range-gain.schema';
import { productPassSchema } from './api/product-pass.schema';
import { fadingSchema } from './api/fading.schema';
import { productScopeSchema } from './api/product-scope.schema';
import { ProductScope } from './entities/product-scope.entity';
import { ProductScopeVersion } from './entities/product-scope-version.entity';
import { ProductScopeReadService } from './product-scope/product-scope-read.service';
import {
    ProductScopeResolver,
    ProductScopeVersionResolver,
} from './product-scope/product-scope.resolver';
import { ProductScopeService } from './product-scope/product-scope.service';
import { ScopePinService } from './product-scope/scope-pin.service';
import { ProductRuleRowsService } from './product/product-rule-rows.service';
import { partnerTerritorySchema } from './api/partner-territory.schema';
import { PartnerTerritoryBackfillLog } from './entities/partner-territory-backfill-log.entity';
import { PartnerTerritoryMember } from './entities/partner-territory-member.entity';
import { PartnerMembershipSyncService } from './partner-territory/partner-membership-sync.service';
import { PartnerTerritoryMemberService } from './partner-territory/partner-territory-member.service';
import { PartnerPrimaryTerritoryResolutionService } from './partner-territory/primary-resolution/primary-resolution.service';
import { PartnerPrimaryTerritoryResolutionResolver } from './partner-territory/primary-resolution/primary-resolution.resolver';
import { PartnerPrimaryTerritoryResolution } from './entities/partner-primary-territory-resolution.entity';
import { primaryResolutionSchema } from './api/primary-resolution.schema';
import { PartnerTerritoryReadService } from './partner-territory/partner-territory-read.service';
import { PartnerTerritoryResolver } from './partner-territory/partner-territory.resolver';
import { FadingBaseService } from './fading/fading-base.service';
import { FadingDetailsService } from './fading/fading-details.service';
import { FadingResolver } from './fading/fading.resolver';
import { FadingService } from './fading/fading.service';
import { TerritoryProductControlRefresh } from './entities/territory-product-control-refresh.entity';
import { TerritoryProductSize } from './entities/territory-product-size.entity';
import { ControlRefreshService } from './product/control-refresh.service';
import { ProductCoveragePassService } from './product/product-coverage-pass.service';
import { ProductSizeService } from './product/product-size.service';
import { TerritoryProductPassResolver } from './territory-product-pass.resolver';
import { TerritoryRangeGainApplication } from './entities/territory-range-gain-application.entity';
import { RangeGainFeedService } from './product/range-gain-feed.service';
import { RangeGainReadService } from './product/range-gain-read.service';
import { RangeGainService } from './product/range-gain.service';
import { TerritoryRangeGainResolver } from './territory-range-gain.resolver';
import { ControlRulesService } from './product/control-rules.service';
import { ControlUncoveredService } from './product/control-uncovered.service';
import { ProductConflictsService } from './product/product-conflicts.service';
import { ProductRangeService } from './product/product-range.service';
import { ManufacturerLookupService } from './product/manufacturer-lookup.service';
import { ProductListPreviewService } from './product/product-list-preview.service';
import { ProductRulesService } from './product/product-rules.service';
import { ProductSliceService } from './product/product-slice.service';
import { ProductCoverageService } from './product/product-coverage.service';
import { ViolationDetectionService } from './product/violation-detection.service';
import { ViolationDriftService } from './product/violation-drift.service';
import {
    PRODUCT_VIOLATION_NOTIFICATION_TYPE,
    ViolationNotificationService,
} from './product/violation-notification.service';
import { ViolationReadService } from './product/violation-read.service';
import { createProductViolationTask } from './product/violation.scheduled-task';
import { TerritoryViolationResolver } from './territory-violation.resolver';
import { partnerRefSchema } from './api/partner-ref.schema';
import { PartnerRefLoader } from './partner-ref.loader';
import {
    ConflictPartnerResolver,
    TransferCustomerPartnerResolver,
    UncoveredPartnerResolver,
    ViolationPartnerResolver,
} from './partner-ref.resolver';
import { TerritoryProductViolation } from './entities/territory-product-violation.entity';
import { TerritoryProductResolver } from './territory-product.resolver';
import { TerritoryProductControlResolver } from './territory-product-control.resolver';
import { TerritoryProductControlRange } from './entities/territory-product-control-range.entity';
import { TerritoryProductControlRule } from './entities/territory-product-control-rule.entity';
import { EffectiveDateService } from './effective-date.service';
import { EntityVersionScopeRegistrar } from './entity-version-scope.registrar';
import { SalesChannel } from './entities/sales-channel.entity';
import { TerritoryControl } from './entities/territory-control.entity';
import { TerritoryControlService } from './territory-control.service';
import { Territory } from './entities/territory.entity';
import { TerritoryAssignee } from './entities/territory-assignee.entity';
import { TerritoryCounterpartyProduct } from './entities/territory-counterparty-product.entity';
import { TerritoryRangeChange } from './entities/territory-range-change.entity';
import { TerritoryRangeChangeService } from './product/territory-range-change.service';
import { TerritoryProductRange } from './entities/territory-product-range.entity';
import { TerritoryProductRule } from './entities/territory-product-rule.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { TerritoryTransferRequest } from './entities/territory-transfer-request.entity';
import { SalesChannelResolver } from './sales-channel.resolver';
import { SalesChannelService } from './sales-channel.service';
import { TerritoriesResolver } from './territories.resolver';
import { TerritoryCompositionService } from './territory-composition.service';
import { TerritoryCoverageService } from './territory-coverage.service';
import { TerritoryUnassignedFeedService } from './territory-unassigned-feed.service';
import { TerritoryFillService } from './territory-fill.service';
import { TerritoryJournalService } from './territory-journal.service';
import { TerritoryReadService } from './territory-read.service';
import { TerritoryDefectService } from './territory-defect.service';
import { TerritoryScopeService } from './territory-scope.service';
import { TerritoryTransferApplyService } from './territory-transfer-apply.service';
import { TerritoryTransferReadService } from './territory-transfer-read.service';
import { TerritoryTransferResolver } from './territory-transfer.resolver';
import { TerritoryPeopleService } from './territory-people.service';
import { TerritoryTransferTargetsService } from './territory-transfer-targets.service';
import { TerritoryTransferService } from './territory-transfer.service';
import { TerritoryLifecycleService } from './territory-lifecycle.service';
import { TerritoryWriteService } from './territory-write.service';
import { TransferRequestPort } from './transfer-request.port';
import { TransferPairService } from './transfer-pair.service';
import { ProductTransferService } from './product/product-transfer.service';
import { ProductTransferApplyService } from './product/product-transfer-apply.service';
import { ProductTransferPlanService } from './product/product-transfer-plan.service';
import { ProductTransferSqlService } from './product/product-transfer-sql.service';

@VendurePlugin({
    imports: [
        PluginCommonModule,
        AccessControlPlugin,
        AnalyticsPlugin,
        CounterpartyPlugin,
        VersioningPlugin,
        ChangeJournalPlugin,
        NotificationPlugin,
        NumberingPlugin,
        PartnersPlugin,
    ],
    entities: [
        SalesChannel,
        TerritoryControl,
        Territory,
        TerritoryMember,
        PartnerTerritoryMember,
        PartnerTerritoryBackfillLog,
        PartnerPrimaryTerritoryResolution,
        TerritoryAssignee,
        TerritoryTransferRequest,
        TerritoryProductRule,
        TerritoryProductRange,
        TerritoryProductControlRule,
        TerritoryProductControlRange,
        TerritoryCounterpartyProduct,
        TerritoryRangeChange,
        TerritoryProductViolation,
        TerritoryRangeGainApplication,
        TerritoryProductControlRefresh,
        TerritoryProductSize,
        ProductScope,
        ProductScopeVersion,
    ],
    providers: [
        registerNotificationTypes([PRODUCT_VIOLATION_NOTIFICATION_TYPE]),
        AdministratorDirectory,
        SalesChannelService,
        TerritoryControlService,
        TerritoryScopeService,
        TerritoryReadService,
        TerritoryDefectService,
        TerritoryWriteService,
        TerritoryLifecycleService,
        PartnerTerritoryMemberService,
        PartnerMembershipSyncService,
        PartnerTerritoryReadService,
        PartnerPrimaryTerritoryResolutionService,
        TerritoryFillService,
        TerritoryCoverageService,
        TerritoryUnassignedFeedService,
        EntityVersionScopeRegistrar,
        TerritoryJournalService,
        TerritoryCompositionService,
        TerritoryTransferService,
        TransferPairService,
        ProductTransferService,
        ProductTransferApplyService,
        ProductTransferPlanService,
        ProductTransferSqlService,
        TerritoryTransferApplyService,
        TerritoryTransferReadService,
        TerritoryTransferTargetsService,
        TerritoryPeopleService,
        PositionAccessService,
        StaffPositionReadService,
        StaffPositionWriteService,
        TransferRequestPort,
        EffectiveDateService,
        ProductRangeService,
        ProductListPreviewService,
        ManufacturerLookupService,
        ProductSliceService,
        ProductRulesService,
        ProductConflictsService,
        ViolationDriftService,
        ViolationDetectionService,
        ViolationNotificationService,
        ViolationReadService,
        PartnerRefLoader,
        GapReportService,
        ProductCoverageService,
        ControlRulesService,
        ControlUncoveredService,
        ControlRefreshService,
        ProductSizeService,
        ProductCoveragePassService,
        TerritoryRangeChangeService,
        RangeGainReadService,
        RangeGainService,
        RangeGainFeedService,
        FadingBaseService,
        FadingDetailsService,
        FadingService,
        ProductScopeService,
        ProductScopeReadService,
        ScopePinService,
        ProductRuleRowsService,
    ],
    exports: [
        TerritoryScopeService,
        TerritoryRangeChangeService,
        TerritoryReadService,
        TerritoryCompositionService,
        TerritoryTransferApplyService,
        TransferRequestPort,
        TerritoryUnassignedFeedService,
        RangeGainFeedService,
        ProductScopeReadService,
    ],
    adminApiExtensions: {
        schema: concatAST([
            territoriesApiExtensions,
            territoryTransferSchema,
            territoryProductSchema,
            territoryViolationSchema,
            gapReportSchema,
            productControlSchema,
            territoryRangeGainSchema,
            productPassSchema,
            fadingSchema,
            partnerTerritorySchema,
            staffPositionSchema,
            partnerRefSchema,
            primaryResolutionSchema,
            productScopeSchema,
        ]),
        resolvers: [
            TerritoriesResolver,
            StaffPositionResolver,
            SalesChannelResolver,
            TerritoryTransferResolver,
            TerritoryProductResolver,
            TerritoryViolationResolver,
            GapReportResolver,
            TerritoryProductControlResolver,
            TerritoryRangeGainResolver,
            TerritoryProductPassResolver,
            FadingResolver,
            PartnerTerritoryResolver,
            PartnerPrimaryTerritoryResolutionResolver,
            ViolationPartnerResolver,
            UncoveredPartnerResolver,
            TransferCustomerPartnerResolver,
            ConflictPartnerResolver,
            ProductScopeResolver,
            ProductScopeVersionResolver,
        ],
    },
    configuration: (config: RuntimeVendureConfig) => {
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createProductViolationTask(),
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class TerritoriesPlugin {}
