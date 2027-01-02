import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    NotificationTypeSetting,
    NotificationTypeSettingService,
} from '@mivend/plugin-notification';
import { Department } from '@mivend/plugin-access-control';
import {
    PLANNING_MODEL_ENTITIES,
    SalesPlan,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanPart,
    SalesPlanVersion,
    SalesPlanRangeDismissal,
} from '@mivend/plugin-sales-planning';
import {
    SalesChannel,
    Territory,
    TerritoryRangeChange,
    TerritoryTransferRequest,
} from '@mivend/plugin-territories';
import { createTestSchema, testDataSourceConnectionOptions, testRequestContext } from 'shared';

import { ExternalPlanReviewTask } from '../../entities/external-plan-review-task.entity';

const ENTITIES = [
    NotificationTypeSetting,
    Department,
    SalesChannel,
    Territory,
    TerritoryRangeChange,
    TerritoryTransferRequest,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanRangeDismissal,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanPart,
    ExternalPlanReviewTask,
];

export async function createPlanReviewDatabase(schema: string, extra: object): Promise<DataSource> {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "administrator" ("id" serial PRIMARY KEY, "customFieldsErpid" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE "partner_counterparty" ("id" serial PRIMARY KEY, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE "partner_territory_member" ("id" serial PRIMARY KEY, "uuid" uuid DEFAULT gen_random_uuid(), "partnerId" int, "territoryId" int, "channelId" int, "kind" varchar DEFAULT 'primary', "validFrom" date, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE "territory_counterparty_product" ("id" serial PRIMARY KEY, "counterpartyId" int, "productId" int, "territoryId" int, "validFrom" date, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE "channel" ("id" serial PRIMARY KEY, "defaultCurrencyCode" varchar)`,
    );
    return dataSource;
}

// One approved plan of a primary territory and one range change that took a product from its member.
export async function seedPlanReview(
    dataSource: DataSource,
    settings: NotificationTypeSettingService,
    changeUuid: string,
): Promise<number> {
    const ctx = testRequestContext;
    await dataSource.query(
        `TRUNCATE external_plan_review_task, partner_territory_member, partner_counterparty, territory_counterparty_product, territory_range_change, sales_plan_part, sales_plan_line, sales_plan_version, sales_plan_range_dismissal, sales_plan, territory, sales_channel, department, administrator, channel, notification_type_setting, territory_transfer_request RESTART IDENTITY CASCADE`,
    );
    await dataSource.query(`INSERT INTO "channel" ("defaultCurrencyCode") VALUES ('RUB')`);
    await dataSource.query(`INSERT INTO "administrator" ("customFieldsErpid") VALUES ('head-1')`);
    await dataSource.query(`INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'North')`);
    await dataSource.query(
        `INSERT INTO "sales_channel" ("uuid", "name", "active") VALUES (gen_random_uuid(), 'b2b', true)`,
    );
    await dataSource.query(
        `INSERT INTO "territory" ("uuid", "name", "departmentErpId", "channelId", "headAdministratorId", "type")
         VALUES (gen_random_uuid(), 'Primary A', 'dept-1', 1, '1', 'primary')`,
    );
    const version = await dataSource.getRepository(SalesPlanVersion).save(
        new SalesPlanVersion({
            planId: 1,
            versionNumber: 1,
            status: 'approved',
            basis: 'orders',
            createdByAdministratorId: '1',
            acknowledgedRangeChanges: [],
            snapshot: {
                method: 'manual',
                filters: {},
                baseline: null,
                kpis: { turnover: { unit: 'money', factSource: 'turnover' } },
                sets: {},
            },
        }),
    );
    const plan = await dataSource.getRepository(SalesPlan).save(
        new SalesPlan({
            number: '1',
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            departmentErpId: 'dept-1',
            ownerAdministratorId: '1',
            territoryId: 1,
            effectiveVersionId: version.id as number,
        }),
    );
    await dataSource.getRepository(SalesPlanLine).save(
        new SalesPlanLine({
            versionId: version.id as number,
            parentLineId: null,
            kind: 'department',
            subjectId: 'dept-1',
            metric: 'turnover',
            targetAmount: 500000,
            proposalAmount: null,
            amount: 500000,
        }),
    );
    await dataSource.query(
        `INSERT INTO territory (uuid, name, "departmentErpId", "channelId", "headAdministratorId", type)
         VALUES (gen_random_uuid(), 'Brand desk', 'dept-1', 1, '1', 'product')`,
    );
    await dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, 1, '2026-01-01')`,
    );
    await dataSource.query(
        `INSERT INTO partner_territory_member ("partnerId", "territoryId", "channelId", "validFrom") VALUES (1, 1, 1, '2026-01-01')`,
    );
    await dataSource.query(
        `INSERT INTO territory_counterparty_product ("counterpartyId", "productId", "territoryId", "validFrom") VALUES (1, 1, 2, '2026-12-03')`,
    );
    await dataSource.query(
        `INSERT INTO territory_range_change (uuid, "territoryId", "channelId", "effectiveFrom", pairs, "counterpartyIds", "productIds")
         VALUES ($1, 2, 1, '2026-12-03', 1, '{1}', '{1}')`,
        [changeUuid],
    );
    await settings.register(ctx, 'plan.review');
    await settings.setEnabledFrom(ctx, 'plan.review', '2020-01-01');
    return plan.id as number;
}
