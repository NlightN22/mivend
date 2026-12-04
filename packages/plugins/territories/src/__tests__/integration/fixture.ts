import { PRODUCT_MANUFACTURER_COLUMN } from '../../product/product-rule-sql';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department, ReportingHierarchyService } from '@mivend/plugin-access-control';
import { ChangeJournalEntry, ChangeJournalSubscriber } from '@mivend/plugin-change-journal';
import type { AccessScope } from '@mivend/plugin-access-control';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { AdministratorDirectory } from '../../administrator-directory';
import { SalesChannel } from '../../entities/sales-channel.entity';
import { Territory } from '../../entities/territory.entity';
import { TerritoryControl } from '../../entities/territory-control.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryCounterpartyProduct } from '../../entities/territory-counterparty-product.entity';
import { TerritoryRangeChange } from '../../entities/territory-range-change.entity';
import { TerritoryRangeChangeService } from '../../product/territory-range-change.service';
import { TerritoryProductControlRange } from '../../entities/territory-product-control-range.entity';
import { TerritoryProductControlRule } from '../../entities/territory-product-control-rule.entity';
import { TerritoryProductRange } from '../../entities/territory-product-range.entity';
import { TerritoryProductRule } from '../../entities/territory-product-rule.entity';
import { TerritoryProductViolation } from '../../entities/territory-product-violation.entity';
import { ControlRulesService } from '../../product/control-rules.service';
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
import { TerritoryMember } from '../../entities/territory-member.entity';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import { SalesChannelService } from '../../sales-channel.service';
import { TerritoryControlService } from '../../territory-control.service';
import { TerritoryCoverageService } from '../../territory-coverage.service';
import { TerritoryFillService } from '../../territory-fill.service';
import { TerritoryMemberService } from '../../territory-member.service';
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
import { TransferRequestPort } from '../../transfer-request.port';
import {
    type DatedFill,
    type DatedMembers,
    type DatedRules,
    type DatedTransfers,
    type DatedWrite,
    datedFill,
    datedMembers,
    datedRules,
    datedTransfers,
    datedWrite,
    pinnedDates,
} from './dated-services';

const ENTITIES = [
    SalesChannel,
    TerritoryControl,
    CounterpartyGroupErp,
    Territory,
    TerritoryMember,
    TerritoryAssignee,
    TerritoryTransferRequest,
    TerritoryProductRule,
    TerritoryProductRange,
    TerritoryProductControlRule,
    TerritoryProductControlRange,
    TerritoryCounterpartyProduct,
    TerritoryRangeChange,
    TerritoryProductViolation,
    Counterparty,
    Department,
    ChangeJournalEntry,
];

export interface Fixture {
    schema: string;
    ctx: RequestContext;
    dataSource: DataSource;
    members: DatedMembers;
    productRules: DatedRules;
    brands: ManufacturerLookupService;
    slices: ProductSliceService;
    rangeChanges: TerritoryRangeChangeService;
    ranges: ProductRangeService;
    detection: ViolationDetectionService;
    violations: ViolationReadService;
    productCoverage: ProductCoverageService;
    controlRules: ControlRulesService;
    controlUncovered: ControlUncoveredService;
    // Notifications the sender was asked to store, with the violation uuid as the source.
    sent: Array<{ recipientId: string; sourceId: string; sourceType: string }>;
    product: (name: string, manufacturerId?: number) => Promise<number>;
    collection: (productIds: number[]) => Promise<number>;
    facetValue: (productIds: number[]) => Promise<number>;
    fill: DatedFill;
    coverage: TerritoryCoverageService;
    channels: SalesChannelService;
    controls: TerritoryControlService;
    write: DatedWrite;
    lifecycle: TerritoryLifecycleService;
    read: TerritoryReadService;
    people: TerritoryPeopleService;
    composition: TerritoryCompositionService;
    transfers: DatedTransfers;
    transferApply: TerritoryTransferApplyService;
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
        // The latest end of the approved plans running today, as sales planning would report it.
        planEnd: string | null;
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

const PRODUCT_TABLES_SQL = `
CREATE TABLE "product" ("id" serial PRIMARY KEY, "deletedAt" timestamp, "enabled" boolean NOT NULL DEFAULT true, "${PRODUCT_MANUFACTURER_COLUMN}" integer, "customFieldsExternalid" varchar);
CREATE TABLE "manufacturer" ("id" serial PRIMARY KEY, "externalId" varchar NOT NULL, "name" varchar, "isActive" boolean NOT NULL DEFAULT true);
CREATE TABLE "product_translation" ("id" serial PRIMARY KEY, "baseId" integer NOT NULL, "name" varchar NOT NULL);
CREATE TABLE "product_variant" ("id" serial PRIMARY KEY, "productId" integer NOT NULL, "deletedAt" timestamp);
CREATE TABLE "collection_product_variants_product_variant" ("collectionId" integer NOT NULL, "productVariantId" integer NOT NULL);
CREATE TABLE "product_facet_values_facet_value" ("productId" integer NOT NULL, "facetValueId" integer NOT NULL);
CREATE TABLE "product_variant_facet_values_facet_value" ("productVariantId" integer NOT NULL, "facetValueId" integer NOT NULL);
CREATE TABLE "erp_property" ("id" serial PRIMARY KEY, "entityId" varchar NOT NULL, "name" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true);
CREATE TABLE "erp_property_typed_value" ("id" serial PRIMARY KEY, "ownerId" varchar NOT NULL, "propertyId" varchar NOT NULL, "kind" varchar NOT NULL, "valueKey" varchar NOT NULL, "textValue" text, "numberValue" numeric, "boolValue" boolean);
CREATE TABLE "sales_plan" ("id" serial PRIMARY KEY, "territoryId" integer);`;

async function installExtension(): Promise<void> {
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    const runner = bootstrap.createQueryRunner();
    try {
        await runner.query('SELECT pg_advisory_lock(446001)');
        await runner.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
        await runner.query('SELECT pg_advisory_unlock(446001)');
    } finally {
        await runner.release();
        await bootstrap.destroy();
    }
}

export async function createFixture(
    tag: string,
    options: { journal?: boolean } = {},
): Promise<Fixture> {
    const { schema, extra } = testSchemaOptions(tag);
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    await installExtension();
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        subscribers: options.journal ? [ChangeJournalSubscriber] : [],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "administrator" ("id" integer PRIMARY KEY, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '', "deletedAt" timestamp, "customFieldsErpid" varchar(255));
         CREATE TABLE "employee_manager" ("id" serial PRIMARY KEY, "erpId" varchar NOT NULL, "managerErpIds" varchar[] NOT NULL DEFAULT '{}', "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false)`,
    );
    await dataSource.query(PRODUCT_TABLES_SQL);
    const connection = createTestConnection(dataSource);
    const state: Fixture['state'] = {
        scope: { kind: 'all', administratorId: '1' },
        visible: null,
        departments: new Map(),
        teams: new Map(),
        teamErpIds: new Map(),
        realHierarchy: false,
        notAssignees: new Set(),
        planEnd: null,
        erpIds: new Map([
            ['1', 'erp-1'],
            ['2', 'erp-2'],
        ]),
    };
    const accessScope = { resolveTerritoryScope: async () => state.scope } as never;
    const administrators = { findOneByUserId: async () => null } as never;
    const counterparties = {
        visibleFilteredQb: async () => {
            const qb = dataSource.getRepository(Counterparty).createQueryBuilder('c');
            if (state.visible) {
                qb.where(state.visible.length ? 'c.id IN (:...visibleIds)' : '1 = 0', {
                    visibleIds: state.visible,
                });
            }
            return qb;
        },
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
    let sequence = 0;
    let collectionSeq = 0;
    let facetSeq = 0;
    const channelOf = async (name: string): Promise<SalesChannel> => {
        const repo = dataSource.getRepository(SalesChannel);
        return (
            (await repo.findOneBy({ name })) ?? repo.save(new SalesChannel({ name, active: true }))
        );
    };
    const read = new TerritoryReadService(
        connection,
        scopes,
        new AdministratorDirectory(connection),
    );
    const ranges = new ProductRangeService(connection);
    const slices = new ProductSliceService(connection, ranges);
    const dates = pinnedDates(connection, () => state.planEnd);
    const members = new TerritoryMemberService(connection, scopes, counterparties, slices, dates);
    const productRules = new ProductRulesService(
        connection,
        scopes,
        read,
        ranges,
        slices,
        new ProductListPreviewService(connection),
        dates,
    );
    const controlUncovered = new ControlUncoveredService(connection, scopes);
    const controlRules = new ControlRulesService(
        connection,
        ranges,
        new ProductListPreviewService(connection),
        controlUncovered,
    );
    const sent: Fixture['sent'] = [];
    const sender = {
        send: async (_ctx: unknown, input: Fixture['sent'][number]) => void sent.push(input),
    } as never;
    const detection = new ViolationDetectionService(
        connection,
        new ViolationDriftService(connection, ranges),
        new ViolationNotificationService(connection, sender),
    );
    const port = { enqueued: [] as number[], cancelled: [] as number[] };
    const transferPort = {
        enqueue: async (_ctx: unknown, id: number) => void port.enqueued.push(id),
        cancel: async (_ctx: unknown, id: number) => void port.cancelled.push(id),
    } as unknown as TransferRequestPort;
    let transferNumber = 0;
    const numbering = {
        next: async () => `001${String(++transferNumber).padStart(7, '0')}`,
    } as never;
    const transferApply = new TerritoryTransferApplyService(connection, dates);
    return {
        schema,
        ctx: testRequestContext,
        dataSource,
        channels: new SalesChannelService(connection),
        controls: new TerritoryControlService(connection),
        members: datedMembers(dates, members),
        productRules: datedRules(dates, productRules),
        rangeChanges: new TerritoryRangeChangeService(connection),
        brands: new ManufacturerLookupService(connection),
        slices,
        ranges,
        detection,
        violations: new ViolationReadService(connection, scopes),
        productCoverage: new ProductCoverageService(connection, scopes),
        controlRules,
        controlUncovered,
        sent,
        product: async (name, manufacturerId) => {
            const [{ id }] = await dataSource.query(
                `INSERT INTO "product" ("${PRODUCT_MANUFACTURER_COLUMN}") VALUES ($1) RETURNING id`,
                [manufacturerId ?? null],
            );
            await dataSource.query(
                `INSERT INTO "product_translation" ("baseId", "name") VALUES ($1, $2)`,
                [id, name],
            );
            await dataSource.query(`INSERT INTO "product_variant" ("productId") VALUES ($1)`, [id]);
            return id as number;
        },
        collection: async productIds => {
            collectionSeq += 1;
            await dataSource.query(
                `INSERT INTO "collection_product_variants_product_variant" ("collectionId", "productVariantId")
                 SELECT $1, id FROM "product_variant" WHERE "productId" = ANY($2::int[])`,
                [collectionSeq, productIds],
            );
            return collectionSeq;
        },
        facetValue: async productIds => {
            facetSeq += 1;
            await dataSource.query(
                `INSERT INTO "product_facet_values_facet_value" ("productId", "facetValueId") SELECT unnest($1::int[]), $2`,
                [productIds, facetSeq],
            );
            return facetSeq;
        },
        coverage: new TerritoryCoverageService(connection, scopes),
        fill: datedFill(
            dates,
            new TerritoryFillService(connection, scopes, counterparties, members),
        ),
        write: datedWrite(dates, new TerritoryWriteService(connection, scopes, directory, dates)),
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
                counterparties,
                numbering,
                directory,
                transferApply,
                transferPort,
                dates,
            ),
        ),
        transferApply,
        transferRead: new TerritoryTransferReadService(connection, read),
        targets: new TerritoryTransferTargetsService(connection),
        port,
        state,
        reset: async () => {
            await dataSource.query(
                'TRUNCATE "administrator", "employee_manager", "territory_control", "counterparty_group_erp", "territory_member", "territory_product_rule", "territory_product_range", "territory_product_control_rule", "territory_product_control_range", "territory_counterparty_product", "territory_range_change", "territory_product_violation", "product_translation", "product_variant", "product", "manufacturer", "collection_product_variants_product_variant", "product_facet_values_facet_value", "product_variant_facet_values_facet_value", "erp_property", "erp_property_typed_value", "sales_plan", "territory_assignee", "territory_transfer_request", "territory", "sales_channel", "counterparty", "department" RESTART IDENTITY CASCADE',
            );
            state.scope = { kind: 'all', administratorId: '1' };
            state.visible = null;
            state.departments = new Map();
            state.teams.clear();
            state.teamErpIds.clear();
            state.realHierarchy = false;
            state.notAssignees.clear();
            state.planEnd = null;
            state.erpIds = new Map([
                ['1', 'erp-1'],
                ['2', 'erp-2'],
            ]);
            sent.length = 0;
            port.enqueued.length = 0;
            port.cancelled.length = 0;
        },
        counterparty: (isActive, departmentId, groupErpId = 'grp-1', managerId) => {
            sequence += 1;
            return dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: `cp-${sequence}`,
                    legalName: `Legal ${sequence}`,
                    shortName: `Short ${sequence}`,
                    isActive,
                    departmentId: departmentId ?? null,
                    managerErpId: managerId ? `erp-${managerId}` : null,
                    erpGroupLabel: groupErpId,
                } as never),
            );
        },
        watch: async (groupErpId, channelName) => {
            const channel = await channelOf(channelName);
            const groups = dataSource.getRepository(CounterpartyGroupErp);
            if (!(await groups.findOneBy({ erpId: groupErpId }))) {
                await groups.save(
                    Object.assign(new CounterpartyGroupErp(), {
                        erpId: groupErpId,
                        name: `Group ${groupErpId}`,
                    }),
                );
            }
            await dataSource
                .getRepository(TerritoryControl)
                .save(new TerritoryControl({ groupErpId, channelId: Number(channel.id) }));
        },
        channel: async (name, active = true) => {
            const channel = await channelOf(name);
            if (channel.active === active) return channel;
            channel.active = active;
            return dataSource.getRepository(SalesChannel).save(channel);
        },
        territory: async (name, departmentErpId, channelName, headId = '1', type = 'primary') => {
            const channel = await channelOf(channelName);
            return dataSource.getRepository(Territory).save(
                new Territory({
                    name,
                    departmentErpId,
                    channelId: Number(channel.id),
                    headAdministratorId: headId,
                    type,
                }),
            );
        },
    };
}
