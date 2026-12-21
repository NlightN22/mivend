import { type RequestContext } from '@vendure/core';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import { PartnerOwnerLookupService, PartnerScopeService } from '@mivend/plugin-partners';
import { createTestConnection, testRequestContext } from 'shared';
import { AdministratorDirectory } from '../../administrator-directory';
import { TerritoryRangeChangeService } from '../../product/territory-range-change.service';
import { ControlRulesService } from '../../product/control-rules.service';
import { ControlRefreshService } from '../../product/control-refresh.service';
import { ProductCoveragePassService } from '../../product/product-coverage-pass.service';
import { ProductSizeService } from '../../product/product-size.service';
import { GapReportService } from '../../gaps/gap-report.service';
import { ControlUncoveredService } from '../../product/control-uncovered.service';
import { ProductCoverageService } from '../../product/product-coverage.service';
import { ViolationDetectionService } from '../../product/violation-detection.service';
import { ViolationDriftService } from '../../product/violation-drift.service';
import { ViolationNotificationService } from '../../product/violation-notification.service';
import { ViolationReadService } from '../../product/violation-read.service';
import { ProductRangeService } from '../../product/product-range.service';
import { ManufacturerLookupService } from '../../product/manufacturer-lookup.service';
import { ProductListPreviewService } from '../../product/product-list-preview.service';
import { ProductRulesService } from '../../product/product-rules.service';
import { ProductSliceService } from '../../product/product-slice.service';
import { ProductTransferApplyService } from '../../product/product-transfer-apply.service';
import { ProductTransferPlanService } from '../../product/product-transfer-plan.service';
import { ProductTransferService } from '../../product/product-transfer.service';
import { ProductTransferSqlService } from '../../product/product-transfer-sql.service';
import { RangeGainFeedService } from '../../product/range-gain-feed.service';
import { RangeGainReadService } from '../../product/range-gain-read.service';
import { RangeGainService } from '../../product/range-gain.service';
import { TransferPairService } from '../../transfer-pair.service';
import { SalesChannelService } from '../../sales-channel.service';
import { TerritoryControlService } from '../../territory-control.service';
import { TerritoryCoverageService } from '../../territory-coverage.service';
import { TerritoryFillService } from '../../territory-fill.service';
import { PartnerTerritoryMemberService } from '../../partner-territory/partner-territory-member.service';
import { TerritoryPeopleService } from '../../territory-people.service';
import { TerritoryReadService } from '../../territory-read.service';
import { TerritoryCompositionService } from '../../territory-composition.service';
import { TerritoryLifecycleService } from '../../territory-lifecycle.service';
import { TerritoryScopeService } from '../../territory-scope.service';
import { TerritoryTransferApplyService } from '../../territory-transfer-apply.service';
import { TerritoryTransferReadService } from '../../territory-transfer-read.service';
import { TerritoryTransferTargetsService } from '../../territory-transfer-targets.service';
import { TerritoryTransferService } from '../../territory-transfer.service';
import { TerritoryWriteService } from '../../territory-write.service';
import { PositionAccessService } from '../../positions/position-access.service';
import { StaffPositionReadService } from '../../positions/staff-position-read.service';
import { StaffPositionWriteService } from '../../positions/staff-position-write.service';
import { TransferRequestPort } from '../../transfer-request.port';
import {
    datedFill,
    datedMembers,
    datedRules,
    datedTransfers,
    datedWrite,
    PinnedDates,
} from './dated-services';

import { createFixtureDatabase } from './fixture-db';
import { partnerFixture } from './fixture-partner';
import { fixtureSeeders } from './fixture-data';
import { TerritoryDefectService } from '../../territory-defect.service';
import { initialState, resetFixture } from './fixture-state';
import { scopeServices, sequenceNumbering } from './fixture-scope';
import type { Fixture } from './fixture-types';

export type { Fixture } from './fixture-types';

export async function createFixture(
    tag: string,
    options: { journal?: boolean; mirror?: boolean } = {},
): Promise<Fixture> {
    const { schema, dataSource } = await createFixtureDatabase(
        tag,
        options.journal ?? false,
        options.mirror ?? false,
    );
    const connection = createTestConnection(dataSource, { lockScope: schema });
    const state = initialState();
    const accessScope = { resolveTerritoryScope: async () => state.scope } as never;
    const administrators = { findOneByUserId: async () => null } as never;
    const counterparties = {
        visibleFilteredQb: async () => {
            // Ordered like the real list builder, so an aggregate over it has to clear the order.
            const qb = dataSource
                .getRepository(Counterparty)
                .createQueryBuilder('c')
                .orderBy('c.shortName', 'ASC');
            if (state.visible) {
                qb.where(state.visible.length ? 'c.id IN (:...visibleIds)' : '1 = 0', {
                    visibleIds: state.visible,
                });
            }
            return qb;
        },
        visibleIdsSql: async () =>
            state.visible
                ? {
                      sql: `SELECT CAST("id" AS text) FROM "counterparty" WHERE ${state.visible.length ? '"id" IN (:...fixtureVisibleIds)' : '1 = 0'}`,
                      params: { fixtureVisibleIds: state.visible },
                  }
                : null,
    } as never;
    const directory = {
        names: async (_ctx: unknown, ids: string[]) => new Map(ids.map(id => [id, `Person ${id}`])),
        departmentOf: async (_ctx: unknown, id: string) => state.departments.get(id),
        erpIdOf: async (_ctx: unknown, id: string) => state.erpIds.get(id) ?? null,
        candidates: async (_ctx: unknown, _team: string[] | null, onlyId?: string) =>
            onlyId && !state.notAssignees.has(onlyId)
                ? [{ id: onlyId, name: `Person ${onlyId}` }]
                : [],
    } as unknown as AdministratorDirectory;
    const realTeams = new ReportingHierarchyService(connection);
    const hierarchy = {
        team: async (ctx: RequestContext, id: string) => {
            if (state.realHierarchy) return realTeams.team(ctx, id);
            const ids = state.teams.get(id) ?? [id];
            return {
                administratorIds: ids,
                erpIds: state.teamErpIds.get(id) ?? ids.map(i => `erp-${i}`),
            };
        },
    } as never;
    const scopes = new TerritoryScopeService(connection, accessScope, administrators, hierarchy);
    const read = new TerritoryReadService(
        connection,
        scopes,
        new AdministratorDirectory(connection),
    );
    const scope = scopeServices(connection);
    const ranges = new ProductRangeService(connection);
    const slices = new ProductSliceService(connection, ranges);
    const dates = new PinnedDates();
    const access = new PositionAccessService(connection);
    const writer = new TerritoryWriteService(connection, scopes, directory, dates, access);
    const partnerScope = { all: true, administratorIds: [] as string[] };
    const partnerScopes = Object.assign(Object.create(PartnerScopeService.prototype), {
        resolve: async () => partnerScope,
        owners: new PartnerOwnerLookupService(connection),
    }) as PartnerScopeService;
    const members = new PartnerTerritoryMemberService(
        connection,
        scopes,
        partnerScopes,
        slices,
        dates,
    );
    const productRules = new ProductRulesService(
        connection,
        scopes,
        read,
        ranges,
        slices,
        new ProductListPreviewService(connection),
        dates,
        ...scope.ruleTail,
    );
    const controlUncovered = new ControlUncoveredService(connection, scopes);
    const controlRefresh = new ControlRefreshService(connection, ranges);
    const controlRules = new ControlRulesService(
        connection,
        ranges,
        new ProductListPreviewService(connection),
        controlUncovered,
        controlRefresh,
    );
    const gainReads = new RangeGainReadService(
        connection,
        new ProductTransferSqlService(connection, scope.ruleRows),
        ranges,
    );
    const sent: Fixture['sent'] = [];
    const sender = {
        send: async (_ctx: unknown, input: Fixture['sent'][number]) => void sent.push(input),
    } as never;
    const detection = new ViolationDetectionService(
        connection,
        new ViolationDriftService(connection, ranges, gainReads, scope.ruleRows),
        new ViolationNotificationService(connection, sender),
        dates,
    );
    const rangeGains = new RangeGainService(
        connection,
        scopes,
        read,
        gainReads,
        slices,
        dates,
        detection,
    );
    const productSize = new ProductSizeService(connection, scopes);
    const coveragePass = new ProductCoveragePassService(controlRefresh, detection, productSize);
    const port = { enqueued: [] as number[], cancelled: [] as number[] };
    const transferPort = {
        enqueue: async (_ctx: unknown, id: number) => void port.enqueued.push(id),
        cancel: async (_ctx: unknown, id: number) => void port.cancelled.push(id),
    } as unknown as TransferRequestPort;
    const numbering = sequenceNumbering('001');
    const transferSql = new ProductTransferSqlService(connection, scope.ruleRows);
    const transferPlans = new ProductTransferPlanService(transferSql, ranges, dates);
    const productApply = new ProductTransferApplyService(connection, transferPlans, ranges, slices);
    const transferApply = new TerritoryTransferApplyService(
        connection,
        dates,
        productApply,
        members,
    );
    const pairs = new TransferPairService(connection, scopes);
    return {
        schema,
        ctx: { ...testRequestContext, userHasPermissions: () => true } as unknown as RequestContext,
        dataSource,
        channels: new SalesChannelService(connection),
        controls: new TerritoryControlService(connection),
        members: datedMembers(dates, members, dataSource),
        partners: partnerFixture(
            dataSource,
            connection,
            scopes,
            dates,
            members,
            partnerScope,
            partnerScopes,
            slices,
            counterparties,
        ),
        productRules: datedRules(dates, productRules),
        ...scope.exposed,
        rangeChanges: new TerritoryRangeChangeService(connection),
        brands: new ManufacturerLookupService(connection),
        slices,
        ranges,
        detection,
        rangeGains,
        gainFeed: new RangeGainFeedService(connection, gainReads, dates),
        violations: new ViolationReadService(connection, scopes),
        productCoverage: new ProductCoverageService(connection, scopes),
        controlRules,
        controlRefresh,
        productSize,
        coveragePass,
        controlUncovered,
        gaps: new GapReportService(connection, scopes, partnerScopes),
        sent,
        ...fixtureSeeders(dataSource),
        coverage: new TerritoryCoverageService(connection, scopes),
        defects: new TerritoryDefectService(connection, scopes),
        fill: datedFill(
            dates,
            new TerritoryFillService(connection, scopes, counterparties, partnerScopes, members),
        ),
        write: datedWrite(dates, writer),
        positions: {
            read: new StaffPositionReadService(connection, scopes, directory),
            write: new StaffPositionWriteService(connection, scopes, directory, access, dates),
            assign: writer.setAssigneePosition.bind(writer),
        },
        lifecycle: new TerritoryLifecycleService(connection, scopes),
        read,
        people: new TerritoryPeopleService(
            connection,
            scopes,
            new AdministratorDirectory(connection),
        ),
        composition: new TerritoryCompositionService(connection, read),
        transfers: datedTransfers(
            dates,
            new TerritoryTransferService(
                connection,
                scopes,
                partnerScopes,
                numbering,
                directory,
                transferApply,
                transferPort,
                pairs,
                productApply,
            ),
            dataSource,
        ),
        productTransfers: new ProductTransferService(
            connection,
            pairs,
            scopes,
            transferPlans,
            transferSql,
            numbering,
            directory,
        ),
        transferApply,
        transferRead: new TerritoryTransferReadService(
            connection,
            read,
            partnerScopes,
            new PartnerOwnerLookupService(connection),
        ),
        targets: new TerritoryTransferTargetsService(connection),
        port,
        state,
        reset: () => {
            partnerScope.all = true;
            partnerScope.administratorIds = [];
            return resetFixture(dataSource, state, sent, port);
        },
    };
}
