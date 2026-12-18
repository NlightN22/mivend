import type { ProductScopeReadService } from '../../product-scope/product-scope-read.service';
import type { ProductScopeService } from '../../product-scope/product-scope.service';
import type { StaffPositionReadService } from '../../positions/staff-position-read.service';
import type { StaffPositionWriteService } from '../../positions/staff-position-write.service';
import type { TerritoryWriteService } from '../../territory-write.service';
import type { ProductTransferService } from '../../product/product-transfer.service';
import { DataSource } from 'typeorm';
import type { RangeGainFeedService } from '../../product/range-gain-feed.service';
import type { RangeGainService } from '../../product/range-gain.service';
import { type RequestContext } from '@vendure/core';
import type { AccessScope } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';

import { SalesChannel } from '../../entities/sales-channel.entity';
import { Territory } from '../../entities/territory.entity';
import { TerritoryRangeChangeService } from '../../product/territory-range-change.service';
import { ControlRulesService } from '../../product/control-rules.service';
import type { ControlRefreshService } from '../../product/control-refresh.service';
import type { ProductCoveragePassService } from '../../product/product-coverage-pass.service';
import type { ProductSizeService } from '../../product/product-size.service';
import type { GapReportService } from '../../gaps/gap-report.service';
import { ControlUncoveredService } from '../../product/control-uncovered.service';
import { ProductCoverageService } from '../../product/product-coverage.service';
import { ViolationDetectionService } from '../../product/violation-detection.service';
import { ViolationReadService } from '../../product/violation-read.service';
import { ProductRangeService } from '../../product/product-range.service';
import { ManufacturerLookupService } from '../../product/manufacturer-lookup.service';
import { ProductSliceService } from '../../product/product-slice.service';
import { SalesChannelService } from '../../sales-channel.service';
import { TerritoryControlService } from '../../territory-control.service';
import type { TerritoryDefectService } from '../../territory-defect.service';
import { TerritoryCoverageService } from '../../territory-coverage.service';
import { TerritoryPeopleService } from '../../territory-people.service';
import { TerritoryReadService } from '../../territory-read.service';
import { TerritoryCompositionService } from '../../territory-composition.service';
import { TerritoryLifecycleService } from '../../territory-lifecycle.service';
import { TerritoryTransferApplyService } from '../../territory-transfer-apply.service';
import { TerritoryTransferReadService } from '../../territory-transfer-read.service';
import { TerritoryTransferTargetsService } from '../../territory-transfer-targets.service';
import type { PartnerFixture } from './fixture-partner';
import {
    type DatedFill,
    type DatedMembers,
    type DatedRules,
    type DatedTransfers,
    type DatedWrite,
} from './dated-services';

export interface Fixture {
    schema: string;
    ctx: RequestContext;
    dataSource: DataSource;
    members: DatedMembers;
    partners: PartnerFixture;
    productRules: DatedRules;
    scopes: ProductScopeService;
    scopeRead: ProductScopeReadService;
    brands: ManufacturerLookupService;
    slices: ProductSliceService;
    rangeChanges: TerritoryRangeChangeService;
    ranges: ProductRangeService;
    detection: ViolationDetectionService;
    rangeGains: RangeGainService;
    gainFeed: RangeGainFeedService;
    violations: ViolationReadService;
    productCoverage: ProductCoverageService;
    controlRules: ControlRulesService;
    controlRefresh: ControlRefreshService;
    productSize: ProductSizeService;
    coveragePass: ProductCoveragePassService;
    controlUncovered: ControlUncoveredService;
    gaps: GapReportService;
    // Notifications the sender was asked to store, with the violation uuid as the source.
    sent: Array<{ recipientId: string; sourceId: string; sourceType: string }>;
    product: (name: string, manufacturerId?: number) => Promise<number>;
    collection: (productIds: number[]) => Promise<number>;
    facetValue: (productIds: number[]) => Promise<number>;
    fill: DatedFill;
    coverage: TerritoryCoverageService;
    defects: TerritoryDefectService;
    channels: SalesChannelService;
    controls: TerritoryControlService;
    write: DatedWrite;
    positions: {
        read: StaffPositionReadService;
        write: StaffPositionWriteService;
        assign: TerritoryWriteService['setAssigneePosition'];
    };
    lifecycle: TerritoryLifecycleService;
    read: TerritoryReadService;
    people: TerritoryPeopleService;
    composition: TerritoryCompositionService;
    transfers: DatedTransfers;
    transferApply: TerritoryTransferApplyService;
    productTransfers: ProductTransferService;
    transferRead: TerritoryTransferReadService;
    targets: TerritoryTransferTargetsService;
    // Transfer ids the port was asked to send or cancel.
    port: { enqueued: number[]; cancelled: number[] };
    // Mutable test knobs: the caller's scope, the counterparties it sees (null = all), the administrators' departments.
    state: {
        scope: AccessScope;
        visible: number[] | null;
        departments: Map<string, string | null>;
        // Administrator id to the administrator ids of the team below and including them (default: only themselves).
        teams: Map<string, string[]>;
        // ERP user ids of a team when it holds people without an administrator (default: `erp-<administrator id>`).
        teamErpIds: Map<string, string[]>;
        // true reads the team from the real hierarchy tables instead of `teams`.
        realHierarchy: boolean;
        erpIds: Map<string, string>;
        // Administrators whose role lacks the assignee right.
        notAssignees: Set<string>;
    };
    reset: () => Promise<void>;
    counterparty: (
        isActive: boolean,
        departmentId?: string,
        groupErpId?: string,
        managerId?: string,
    ) => Promise<Counterparty>;
    // Registers the ERP group and watches it in the channel.
    watch: (groupErpId: string, channelName: string) => Promise<void>;
    channel: (name: string, active?: boolean) => Promise<SalesChannel>;
    territory: (
        name: string,
        departmentErpId: string,
        channelName: string,
        headId?: string,
        type?: 'primary' | 'product',
    ) => Promise<Territory>;
}
