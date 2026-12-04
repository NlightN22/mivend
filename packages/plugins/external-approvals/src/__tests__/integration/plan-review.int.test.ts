import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    NotificationTypeSetting,
    NotificationTypeSettingService,
} from '@mivend/plugin-notification';
import { Department } from '@mivend/plugin-access-control';
import { SalesPlan, SalesPlanLine, SalesPlanVersion } from '@mivend/plugin-sales-planning';
import {
    SalesChannel,
    Territory,
    TerritoryRangeChange,
    TerritoryTransferRequest,
} from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { ExternalPlanReviewTask } from '../../entities/external-plan-review-task.entity';
import { PlanReviewCloseHandler } from '../../plan-review/plan-review-close.handler';
import { PlanReviewFactsService } from '../../plan-review/plan-review-facts.service';
import { PlanReviewTransfersService } from '../../plan-review/plan-review-transfers.service';
import { PlanReviewPlannerService } from '../../plan-review/plan-review-planner.service';
import { PlanReviewSenderService } from '../../plan-review/plan-review-sender.service';

// Real Postgres: the change lock and the sendStatus guard decide who wins when planning, sending and closing race.
const { schema, extra } = testSchemaOptions('external_plan_review');
const ctx = testRequestContext;
const ENTITIES = [
    NotificationTypeSetting,
    Department,
    SalesChannel,
    Territory,
    TerritoryRangeChange,
    TerritoryTransferRequest,
    SalesPlan,
    SalesPlanVersion,
    SalesPlanLine,
    ExternalPlanReviewTask,
];
const CHANGE = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const createActionTask = vi.fn();
let pending: Array<{
    uuid: string;
    productTerritoryName: string;
    effectiveFrom: string;
    products: number;
    customers: number;
}> = [];
let dataSource: DataSource;
let planner: PlanReviewPlannerService;
let sender: PlanReviewSenderService;
let closer: PlanReviewCloseHandler;
let settings: NotificationTypeSettingService;
let planId: number;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    dataSource.query(`SELECT * FROM external_plan_review_task ORDER BY id`);
const change = (uuid = CHANGE): (typeof pending)[number] => ({
    uuid,
    productTerritoryName: 'Brand desk',
    effectiveFrom: '2026-12-03',
    products: 3,
    customers: 2,
});

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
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
        `CREATE TABLE "territory_member" ("id" serial PRIMARY KEY, "territoryId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE "territory_counterparty_product" ("id" serial PRIMARY KEY, "counterpartyId" int, "productId" int, "territoryId" int, "validFrom" date, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE "channel" ("id" serial PRIMARY KEY, "defaultCurrencyCode" varchar)`,
    );
    const connection = createTestConnection(dataSource);
    const requestContextService = { create: async () => ctx };
    settings = new NotificationTypeSettingService(connection);
    planner = new PlanReviewPlannerService(
        connection,
        new PlanReviewFactsService(connection),
        { pending: async () => pending } as never,
        new PlanReviewTransfersService(connection),
        settings,
        requestContextService as never,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    sender = new PlanReviewSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        requestContextService as never,
    );
    closer = new PlanReviewCloseHandler(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    pending = [change()];
    await dataSource.query(
        `TRUNCATE external_plan_review_task, territory_member, territory_counterparty_product, territory_range_change, sales_plan_line, sales_plan_version, sales_plan, territory, sales_channel, department, administrator, channel, notification_type_setting, territory_transfer_request RESTART IDENTITY CASCADE`,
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
            snapshot: { method: 'manual', filters: {}, baseline: null, kpis: {}, sets: {} },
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
    planId = plan.id as number;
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
        `INSERT INTO territory_member ("territoryId", "counterpartyId", "validFrom") VALUES (1, 1, '2026-01-01')`,
    );
    await dataSource.query(
        `INSERT INTO territory_counterparty_product ("counterpartyId", "productId", "territoryId", "validFrom") VALUES (1, 1, 2, '2026-12-03')`,
    );
    await dataSource.query(
        `INSERT INTO territory_range_change (uuid, "territoryId", "channelId", "effectiveFrom", pairs, "counterpartyIds", "productIds")
         VALUES ($1, 2, 1, '2026-12-03', 1, '{1}', '{1}')`,
        [CHANGE],
    );
    await settings.register(ctx, 'plan.review');
    await settings.setEnabledFrom(ctx, 'plan.review', '2020-01-01');
});

describe('plan review task: open, send, close on submit', () => {
    it('queues one open task for a pending change and does not queue it twice', async () => {
        await planner.planAll();
        await planner.planAll();
        const [row] = await rows();
        expect(await rows()).toHaveLength(1);
        expect(row).toMatchObject({
            businessKey: CHANGE,
            ownerErpId: 'head-1',
            revision: 1,
            sendStatus: 'queued',
            planId,
        });
        expect(row.pendingBody).toMatchObject({
            kind: 'plan.review',
            planReview: { planAmount: { amount: '5000.00', currency: 'RUB' } },
        });
    });

    it('sends nothing while the notification type has no enabling date', async () => {
        await settings.setEnabledFrom(ctx, 'plan.review', null);
        await planner.planAll();
        expect(await rows()).toHaveLength(0);
    });

    it('closes the task with a higher revision once a covering revision removed the change from the pending list', async () => {
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        expect((await rows())[0]).toMatchObject({
            sendStatus: 'idle',
            status: 'open',
            pendingBody: null,
        });
        pending = [];
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect(createActionTask.mock.calls[1][0]).toMatchObject({
            businessKey: CHANGE,
            revision: 2,
            closed: true,
        });
        createActionTask.mockResolvedValue({
            status: 200,
            body: { state: 'closed', outcome: 'auto-closed' },
        });
    });

    it('records the closing answer and marks the row closed', async () => {
        await planner.planAll();
        await sender.processDue();
        pending = [];
        createActionTask.mockResolvedValue({
            status: 200,
            body: { state: 'closed', outcome: 'auto-closed' },
        });
        await planner.planAll();
        await sender.processDue();
        expect((await rows())[0]).toMatchObject({ status: 'closed', closedOutcome: 'auto-closed' });
        await planner.planAll();
        expect(createActionTask).toHaveBeenCalledTimes(2);
    });

    it('closes a task Work never received locally, without a request', async () => {
        await planner.planAll();
        pending = [];
        await planner.planAll();
        expect(createActionTask).not.toHaveBeenCalled();
        expect((await rows())[0]).toMatchObject({ status: 'closed', closedOutcome: 'auto-closed' });
    });

    it('leaves a row the sender claimed between the planner read and its local close', async () => {
        await planner.planAll();
        pending = [];
        const sender = dataSource.createQueryRunner();
        await sender.connect();
        await sender.startTransaction();
        // The claim is uncommitted: the planner still reads 'queued' and its close waits on the row lock.
        await sender.query(`UPDATE external_plan_review_task SET "sendStatus" = 'sent'`);
        const planning = planner.planAll();
        await new Promise(resolve => setTimeout(resolve, 500));
        await sender.commitTransaction();
        await sender.release();
        await planning;
        expect((await rows())[0]).toMatchObject({ status: 'open', sendStatus: 'sent' });
        expect((await rows())[0].pendingBody).not.toBeNull();
    });

    it('two concurrent planning passes create one task', async () => {
        await Promise.all([planner.planAll(), planner.planAll()]);
        expect(await rows()).toHaveLength(1);
    });

    it('a failed send keeps the body and is retried, a closed event from Work closes the row', async () => {
        createActionTask.mockResolvedValue({ status: 503, body: null });
        await planner.planAll();
        await sender.processDue();
        expect((await rows())[0]).toMatchObject({ sendStatus: 'queued', retryCount: 1 });
        const event = JSON.stringify({
            eventType: 'action-task.closed',
            payload: { kind: 'plan.review', businessKey: CHANGE, outcome: 'completed' },
        });
        expect(await closer.tryHandle(ctx, event)).toBe('applied');
        expect((await rows())[0]).toMatchObject({ status: 'closed', closedOutcome: 'completed' });
        expect(await closer.tryHandle(ctx, event)).toBe('duplicate');
        await planner.planAll();
        expect(await rows()).toHaveLength(1);
    });

    it('a change that no longer reaches the plan members is not a candidate', async () => {
        await dataSource.query(`UPDATE territory_member SET "territoryId" = 3`);
        const facts = new PlanReviewFactsService(createTestConnection(dataSource));
        expect(await facts.candidatePlanIds(ctx)).toEqual([]);
    });

    it('a terminal 4xx stays failed and is not resent by later planner passes', async () => {
        createActionTask.mockResolvedValue({ status: 400, body: { detail: 'bad planReview' } });
        await planner.planAll();
        await sender.processDue();
        await planner.planAll();
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        expect((await rows())[0]).toMatchObject({
            sendStatus: 'failed',
            revision: 1,
            plannerRequeues: 0,
        });
    });

    it('a failed close keeps its revision across planner passes', async () => {
        await planner.planAll();
        await sender.processDue();
        pending = [];
        createActionTask.mockResolvedValue({ status: 400, body: null });
        await planner.planAll();
        await sender.processDue();
        await planner.planAll();
        await planner.planAll();
        expect((await rows())[0]).toMatchObject({
            sendStatus: 'failed',
            revision: 2,
            pendingCloses: true,
        });
    });
});
