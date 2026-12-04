import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import {
    SalesChannel,
    Territory,
    TerritoryAssignee,
    TerritoryCompositionService,
    TerritoryCounterpartyProduct,
    TerritoryMember,
    TerritoryProductRange,
    TerritoryProductRule,
    TerritoryRangeChange,
    TerritoryReadService,
} from '@mivend/plugin-territories';
import { AdministratorDirectory } from '@mivend/plugin-territories/dist/src/administrator-directory';
import { ProductRangeService } from '@mivend/plugin-territories/dist/src/product/product-range.service';
import { ProductRulesService } from '@mivend/plugin-territories/dist/src/product/product-rules.service';
import { ProductSliceService } from '@mivend/plugin-territories/dist/src/product/product-slice.service';
import { PRODUCT_MANUFACTURER_COLUMN } from '@mivend/plugin-territories/dist/src/product/product-rule-sql';
import { TerritoryMemberService } from '@mivend/plugin-territories/dist/src/territory-member.service';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanVersionRange } from '../../entities/sales-plan-version-range.entity';
import { SalesPlanVersionRule } from '../../entities/sales-plan-version-rule.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { PlanRangeFreezeService } from '../../plan-range-freeze.service';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanPartService } from '../../sales-plan-part.service';
import { SalesPlanTerritoryService } from '../../sales-plan-territory.service';
import { SalesPlanService } from '../../sales-plan.service';
import { TerritoryRangeRowsService } from '../../territory-range-rows.service';
import { installExtension, TABLES_SQL } from './composition-tables';

export const PERIOD = { from: '2999-12-01', to: '2999-12-31' };

const ENTITIES = [
    SalesChannel,
    Territory,
    TerritoryMember,
    TerritoryAssignee,
    TerritoryProductRule,
    TerritoryProductRange,
    TerritoryCounterpartyProduct,
    TerritoryRangeChange,
    Counterparty,
    CounterpartyGroupErp,
    SalesPlan,
    SalesPlanVersion,
    SalesPlanVersionRange,
    SalesPlanVersionRule,
    SalesPlanLine,
    SalesPlanMetric,
    SalesPlanPart,
    SalesSliceSet,
    SalesSliceSetMember,
];

export interface CompositionFixture {
    schema: string;
    ctx: RequestContext;
    dataSource: DataSource;
    connection: ReturnType<typeof createTestConnection>;
    plans: SalesPlanService;
    rows: TerritoryRangeRowsService;
    primary: number;
    channel: number;
    reset: () => Promise<void>;
    createPlan: () => Promise<{ planId: number; versionId: number }>;
    submit: (versionId: number, kind?: 'manager' | 'head', ctx?: RequestContext) => Promise<number>;
    setBrand: (brand: number, from?: string, ctx?: RequestContext) => Promise<unknown>;
    addMember: (customer: 1 | 2, ctx?: RequestContext, from?: string) => Promise<unknown>;
    addCustomerLine: (versionId: number, erpId: string) => Promise<void>;
}

// A primary territory with customer cp-1, a product territory holding cp-1 (and later cp-2) with the brand of the bolt.
export async function createCompositionFixture(tag: string): Promise<CompositionFixture> {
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
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(TABLES_SQL);
    const connection = createTestConnection(dataSource);
    const ctx = testRequestContext;
    const scopes = {
        loadWritable: (_c: unknown, id: number) =>
            dataSource.getRepository(Territory).findOneByOrFail({ id }),
        resolve: async () => ({ kind: 'all', administratorId: '1' }),
    } as never;
    const counterparties = {
        visibleFilteredQb: async () =>
            dataSource.getRepository(Counterparty).createQueryBuilder('c'),
    } as never;
    const read = new TerritoryReadService(
        connection,
        scopes,
        new AdministratorDirectory(connection),
    );
    const ranges = new ProductRangeService(connection);
    const slices = new ProductSliceService(connection, ranges);
    const members = new TerritoryMemberService(connection, scopes, counterparties, slices);
    const rules = new ProductRulesService(connection, scopes, read, ranges, slices, {} as never);
    const administrators = {
        getRepository: (_c: unknown, entity: unknown) =>
            typeof entity === 'function' && entity.name === 'Administrator'
                ? {
                      findOneBy: async ({ id }: { id: string }) => ({
                          customFields: { erpId: `erp-${id}` },
                      }),
                  }
                : connection.getRepository(ctx, entity as never),
        withTransaction: connection.withTransaction.bind(connection),
    };
    const territories = new SalesPlanTerritoryService(
        administrators as never,
        new TerritoryCompositionService(connection, read),
        new PlanRangeFreezeService(connection),
    );
    let sequence = 0;
    const plans = new SalesPlanService(
        connection,
        { next: async () => `001${String(++sequence).padStart(7, '0')}` } as never,
        new SalesPlanKpiFreezeService(connection),
        territories,
    );
    const parts = new SalesPlanPartService(
        connection,
        {
            resolve: async () => ({
                kind: 'own',
                administratorId: '1',
                callerErpId: 'erp-1',
                readErpIds: new Set(['erp-1']),
                departmentErpIds: null,
                rootDepartmentErpId: null,
            }),
        } as never,
        {} as never,
        {} as never,
        { enqueue: async () => undefined } as never,
        { acknowledge: async () => undefined } as never,
        territories,
    );
    const ids = { primary: 0, product: 0, channel: 0, customers: [] as number[] };
    const fixture: CompositionFixture = {
        schema,
        ctx,
        dataSource,
        connection,
        plans,
        rows: new TerritoryRangeRowsService(connection),
        get primary() {
            return ids.primary;
        },
        get channel() {
            return ids.channel;
        },
        setBrand: (brand, from = PERIOD.from, at = ctx) =>
            rules.set(
                at,
                ids.product,
                [{ exclude: false, filter: { manufacturerIds: [brand] } }],
                from,
            ),
        addMember: async (customer, at = ctx, from = '2026-01-01') => {
            const id = ids.customers[customer - 1];
            await members.add(at, ids.primary, [id], from);
            await members.add(at, ids.product, [id], from);
        },
        createPlan: async () => {
            const { plan, version } = await plans.createPlan(ctx, {
                periodStart: PERIOD.from,
                periodEnd: PERIOD.to,
                departmentErpId: 'dept-1',
                territoryId: ids.primary,
                ownerAdministratorId: '9',
                basis: 'orders',
                kpiCodes: ['turnover'],
                createdByAdministratorId: '1',
            });
            return { planId: plan.id as number, versionId: version.id as number };
        },
        submit: async (versionId, kind = 'manager', at = ctx) => {
            const line = await connection
                .getRepository(at, SalesPlanLine)
                .findOneByOrFail({ versionId, kind });
            return parts.submit(at, line.id as number);
        },
        addCustomerLine: async (versionId, erpId) => {
            const drafts = (
                await dataSource
                    .getRepository(SalesPlanLine)
                    .find({ where: { versionId }, order: { id: 'ASC' } })
            ).map(l => ({
                key: String(l.id),
                parentKey: l.parentLineId === null ? null : String(l.parentLineId),
                kind: l.kind,
                subjectId: l.subjectId,
                metric: l.metric,
                targetAmount: 0,
                proposalAmount: null,
                amount: 0,
            }));
            const manager = drafts.find(l => l.kind === 'manager')!;
            await plans.saveLines(ctx, versionId, [
                ...drafts,
                {
                    ...manager,
                    key: 'new',
                    parentKey: manager.key,
                    kind: 'customer',
                    subjectId: erpId,
                },
            ]);
        },
        reset: async () => {
            await dataSource.query(
                `TRUNCATE ${ENTITIES.map(e => `"${dataSource.getMetadata(e).tableName}"`).join(', ')}, "administrator", "department", "product", "product_translation", "product_variant" RESTART IDENTITY CASCADE`,
            );
            await dataSource.query(
                `INSERT INTO "sales_plan_metric" ("code", "name", "additive", "definitionVersion") VALUES ('turnover', 'Turnover', true, 1)`,
            );
            const channel = await dataSource
                .getRepository(SalesChannel)
                .save(new SalesChannel({ name: 'b2b', active: true }));
            ids.channel = Number(channel.id);
            const territory = async (type: 'primary' | 'product'): Promise<number> =>
                Number(
                    (
                        await dataSource.getRepository(Territory).save(
                            new Territory({
                                name: type,
                                departmentErpId: 'dept-1',
                                channelId: ids.channel,
                                headAdministratorId: '1',
                                type,
                            }),
                        )
                    ).id,
                );
            ids.primary = await territory('primary');
            ids.product = await territory('product');
            await dataSource.query(
                `INSERT INTO "territory_assignee" ("uuid", "territoryId", "administratorId", "validFrom") VALUES (gen_random_uuid(), $1, '1', '2026-01-01')`,
                [ids.primary],
            );
            for (const [name, brand] of [
                ['bolt', 10],
                ['nut', 20],
            ] as const) {
                const [{ id }] = await dataSource.query(
                    `INSERT INTO "product" ("${PRODUCT_MANUFACTURER_COLUMN}", "customFieldsExternalid") VALUES ($1, $2) RETURNING id`,
                    [brand, `p-${name}`],
                );
                await dataSource.query(`INSERT INTO "product_variant" ("productId") VALUES ($1)`, [
                    id,
                ]);
            }
            ids.customers = [];
            for (const erpId of ['cp-1', 'cp-2']) {
                const saved = await dataSource.getRepository(Counterparty).save(
                    new Counterparty({
                        erpId,
                        legalName: erpId,
                        shortName: erpId,
                        isActive: true,
                    } as never),
                );
                ids.customers.push(Number(saved.id));
            }
            await fixture.addMember(1);
            await fixture.setBrand(10);
        },
    };
    return fixture;
}
