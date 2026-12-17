import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    NotificationTypeSetting,
    NotificationTypeSettingService,
} from '@mivend/plugin-notification';
import { Department } from '@mivend/plugin-access-control';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
import {
    SalesChannel,
    TerritoryControl,
    Territory,
    TerritoryMember,
    TerritoryUnassignedFeedService,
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
import { ExternalTerritoryTaskEpisode } from '../../entities/external-territory-task-episode.entity';
import { TerritoryTaskCloseHandler } from '../../territory-task/territory-task-close.handler';
import { TerritoryTaskPlannerService } from '../../territory-task/territory-task-planner.service';
import { TerritoryTaskSenderService } from '../../territory-task/territory-task-sender.service';

// Real Postgres: the department lock and the sendStatus guard decide who wins when plans, answers and close events race.
let dataSource: DataSource;
let planner: TerritoryTaskPlannerService;
let sender: TerritoryTaskSenderService;
let closer: TerritoryTaskCloseHandler;
let settings: NotificationTypeSettingService;
const createActionTask = vi.fn();

@Entity('employee_manager')
class TestEmployeeManager {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', array: true, default: '{}' }) managerErpIds!: string[];
    @Column({ type: 'varchar', nullable: true }) absenceReason!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', default: false }) isDeleted!: boolean;
}

const ROOT_ROW = 'EMPLOYEE_MANAGER_ABSENCE_REASON_ROOT_ROW';

const { schema, extra } = testSchemaOptions('external_territory_task');
const ctx = testRequestContext;
const ENTITIES = [
    NotificationTypeSetting,
    Department,
    SalesChannel,
    TerritoryControl,
    Territory,
    TerritoryMember,
    Counterparty,
    CounterpartyGroupErp,
    ExternalTerritoryTaskEpisode,
    TestEmployeeManager,
];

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
        `CREATE TABLE "partner" ("id" serial PRIMARY KEY, "uuid" uuid DEFAULT gen_random_uuid(), "number" varchar, "name" varchar, "status" varchar DEFAULT 'active', "retiredIntoPartnerId" int, "createdAt" timestamp DEFAULT now());
         CREATE TABLE "administrator" ("id" serial PRIMARY KEY, "customFieldsErpid" varchar);
         CREATE TABLE "staff_position" ("id" serial PRIMARY KEY, "administratorId" varchar);
         CREATE TABLE "partner_owner_assignment" ("id" serial PRIMARY KEY, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date);
         CREATE TABLE "territory_assignee" ("id" serial PRIMARY KEY, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date);
         CREATE TABLE "partner_counterparty" ("id" serial PRIMARY KEY, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date);
         CREATE TABLE "partner_territory_member" ("id" serial PRIMARY KEY, "uuid" uuid DEFAULT gen_random_uuid(), "partnerId" int, "territoryId" int, "channelId" int, "kind" varchar DEFAULT 'primary', "validFrom" date, "validTo" date)`,
    );
    const connection = createTestConnection(dataSource);
    const requestContextService = { create: async () => ctx };
    settings = new NotificationTypeSettingService(connection);
    planner = new TerritoryTaskPlannerService(
        connection,
        new TerritoryUnassignedFeedService(connection),
        settings,
        requestContextService as never,
        { instanceType: 'central', sourceId: 'mivend' },
    );
    sender = new TerritoryTaskSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        planner,
        {} as never,
        requestContextService as never,
    );
    closer = new TerritoryTaskCloseHandler(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createActionTask.mockReset();
    await dataSource.query(
        `TRUNCATE external_territory_task_episode, employee_manager, partner, administrator, staff_position, partner_owner_assignment, territory_assignee, territory_control, territory_member, partner_territory_member, partner_counterparty, territory, sales_channel, counterparty, department, notification_type_setting RESTART IDENTITY CASCADE`,
    );
    await dataSource
        .getRepository(SalesChannel)
        .save(new SalesChannel({ name: 'b2b', active: true }));
    await dataSource
        .getRepository(TerritoryControl)
        .save(new TerritoryControl({ groupErpId: 'grp-1', channelId: 1 }));
    await settings.register(ctx, 'territory.unassigned');
    await settings.setEnabledFrom(ctx, 'territory.unassigned', '2000-01-01');
});

// A counterparty under its own partner; the partner is owned by the administrator whose ERP id is the manager.
async function addCounterparty(
    erpId: string,
    departmentId = 'dept-1',
    isActive = true,
    managerErpId: string | null = null,
): Promise<void> {
    const saved = await dataSource.getRepository(Counterparty).save(
        new Counterparty({
            erpId,
            legalName: erpId,
            shortName: erpId,
            isActive,
            departmentId,
            managerErpId,
            erpGroupLabel: 'grp-1',
        } as never),
    );
    const [{ id: partnerId }] = await dataSource.query(
        `INSERT INTO partner ("number", "name") VALUES ($1, $2) RETURNING id`,
        [`9${erpId.replace(/\D/g, '').padStart(6, '0')}`, `Partner ${erpId}`],
    );
    await dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES ($1, $2, '2020-01-01')`,
        [partnerId, saved.id],
    );
    if (!managerErpId) return;
    const admin = await dataSource.query(
        `INSERT INTO administrator ("customFieldsErpid") VALUES ($1) RETURNING id`,
        [managerErpId],
    );
    const position = await dataSource.query(
        `INSERT INTO staff_position ("administratorId") VALUES ($1) RETURNING id`,
        [String(admin[0].id)],
    );
    await dataSource.query(
        `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES ($1, $2, '2020-01-01')`,
        [partnerId, position[0].id],
    );
}

const DEPT_1 = { kind: 'department', id: 'dept-1' } as const;

const episodes = (): Promise<ExternalTerritoryTaskEpisode[]> =>
    dataSource.getRepository(ExternalTerritoryTaskEpisode).find({ order: { episode: 'ASC' } });

const closedEvent = (businessKey: string, outcome: string): string =>
    JSON.stringify({
        eventType: 'action-task.closed',
        payload: { kind: 'territory.unassigned', businessKey, outcome },
    });

describe('territory task episodes', () => {
    it('queues one episode per department with the active unassigned counterparties only', async () => {
        await addCounterparty('cp-1');
        await addCounterparty('cp-2');
        await addCounterparty('cp-3', 'dept-1', false);
        await addCounterparty('cp-4', 'dept-2');
        await planner.planAll();
        const rows = await episodes();
        expect(rows.map(r => r.businessKey).sort()).toEqual(['dept-1:1', 'dept-2:1']);
        const first = rows.find(r => r.businessKey === 'dept-1:1')!;
        expect((first.pendingBody as { items: unknown[] }).items).toHaveLength(2);
    });

    it('lists a partner once with its uuid, number and channel, however many counterparties it has', async () => {
        await addCounterparty('cp-1');
        await dataSource.getRepository(Counterparty).save(
            new Counterparty({
                erpId: 'cp-1b',
                legalName: 'cp-1b',
                shortName: 'cp-1b',
                isActive: true,
                departmentId: 'dept-1',
                erpGroupLabel: 'grp-1',
            } as never),
        );
        await dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom")
             SELECT 1, id, '2020-01-01' FROM counterparty WHERE "erpId" = 'cp-1b'`,
        );
        await planner.planAll();
        const [{ uuid }] = await dataSource.query('SELECT "uuid" FROM partner WHERE id = 1');
        const [row] = await episodes();
        expect((row.pendingBody as { items: unknown[] }).items).toEqual([
            {
                counterpartyId: uuid,
                counterpartyName: 'Partner cp-1 (9000001)',
                channelId: expect.any(String),
                channelName: 'b2b',
                daysWithoutTerritory: expect.any(Number),
                partnerUuid: uuid,
                partnerNumber: '9000001',
                partnerName: 'Partner cp-1',
                counterpartiesCount: 2,
            },
        ]);
    });

    it('replaces the items of a task opened for counterparties with the partner items in the next revision', async () => {
        await addCounterparty('cp-1');
        createActionTask.mockResolvedValue({ status: 201, body: { state: 'open', revision: 1 } });
        await planner.planAll();
        await sender.processDue();
        await dataSource.query(
            `UPDATE external_territory_task_episode SET "ackedHash" = 'counterparty-items'`,
        );
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect(createActionTask.mock.calls[1][0]).toMatchObject({
            businessKey: 'dept-1:1',
            revision: 2,
            items: [{ counterpartyName: 'Partner cp-1 (9000001)', partnerName: 'Partner cp-1' }],
        });
        expect(await episodes()).toHaveLength(1);
    });

    it('sends the task to the head of the counterparty manager, the manager when there is no head, and the top of the hierarchy when there is no manager', async () => {
        await dataSource.getRepository(TestEmployeeManager).save([
            { erpId: 'mgr-a', managerErpIds: ['head-1'] },
            { erpId: 'mgr-b', managerErpIds: [] },
            { erpId: 'mgr-gone', managerErpIds: ['head-9'], isDeleted: true },
            { erpId: 'top-1', managerErpIds: [], absenceReason: ROOT_ROW },
        ]);
        await addCounterparty('cp-1', 'dept-1', true, 'mgr-a');
        await addCounterparty('cp-2', 'dept-2', true, 'mgr-b');
        await addCounterparty('cp-3', 'dept-3', true, 'mgr-gone');
        await addCounterparty('cp-4', 'dept-4');
        await planner.planAll();
        const rows = await episodes();
        expect(rows.map(r => [r.subjectKind, r.subjectErpId]).sort()).toEqual([
            ['assignee', 'head-1'],
            ['assignee', 'mgr-b'],
            ['assignee', 'mgr-gone'],
            ['assignee', 'top-1'],
        ]);
        const head = rows.find(r => r.subjectErpId === 'head-1')!;
        expect(head.pendingBody).toMatchObject({
            businessKey: 'head-1:1',
            assignee: { system: 'erp', id: 'head-1' },
        });
        expect(head.pendingBody).not.toHaveProperty('department');
    });

    it('falls back to the department of a counterparty without a manager when the hierarchy has no single top', async () => {
        await addCounterparty('cp-5', 'dept-5');
        await planner.planAll();
        expect((await episodes()).map(r => [r.subjectKind, r.subjectErpId])).toEqual([
            ['department', 'dept-5'],
        ]);
    });

    it('two concurrent plans of one department create exactly one episode', async () => {
        await addCounterparty('cp-1');
        await Promise.all([planner.planOne(ctx, DEPT_1), planner.planOne(ctx, DEPT_1)]);
        expect(await episodes()).toHaveLength(1);
    });

    it('sends once, then does not resend unchanged content', async () => {
        await addCounterparty('cp-1');
        createActionTask.mockResolvedValue({ status: 201, body: { state: 'open', revision: 1 } });
        await planner.planAll();
        await sender.processDue();
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        const [row] = await episodes();
        expect(row).toMatchObject({ sendStatus: 'idle', status: 'open', revision: 1 });
    });

    it('sends the empty list once to close and closes the episode on our side', async () => {
        await addCounterparty('cp-1');
        createActionTask.mockResolvedValue({ status: 200, body: { state: 'open' } });
        await planner.planAll();
        await sender.processDue();
        await dataSource.query(`UPDATE counterparty SET "isActive" = false`);
        createActionTask.mockResolvedValue({
            status: 200,
            body: { state: 'closed', outcome: 'auto-closed' },
        });
        await planner.planAll();
        await sender.processDue();
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect(createActionTask.mock.calls[1][0]).toMatchObject({ revision: 2, items: [] });
        expect(await episodes()).toMatchObject([
            { status: 'closed', closedOutcome: 'auto-closed' },
        ]);
    });

    it('a 409 for a completed task opens a new episode with a new business key', async () => {
        await addCounterparty('cp-1');
        createActionTask.mockResolvedValueOnce({ status: 201, body: { state: 'open' } });
        await planner.planAll();
        await sender.processDue();
        await dataSource.query(`UPDATE partner SET "createdAt" = "createdAt" - interval '1 day'`);
        createActionTask.mockResolvedValueOnce({ status: 409, body: { outcome: 'completed' } });
        await planner.planAll();
        await sender.processDue();
        createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
        await sender.processDue();
        const rows = await episodes();
        expect(rows.map(r => [r.businessKey, r.status, r.closedOutcome])).toEqual([
            ['dept-1:1', 'closed', 'completed'],
            ['dept-1:2', 'open', null],
        ]);
        expect(createActionTask.mock.calls[2][0]).toMatchObject({
            businessKey: 'dept-1:2',
            revision: 1,
        });
    });

    it('a 400 stays failed and is not swallowed', async () => {
        await addCounterparty('cp-1');
        createActionTask.mockResolvedValue({ status: 400, body: { detail: 'bad' } });
        await planner.planAll();
        await sender.processDue();
        const [row] = await episodes();
        expect(row).toMatchObject({ sendStatus: 'failed', httpStatus: 400 });
        expect(row.lastError).toContain('400');
    });

    it('the closed event is idempotent, ignores unknown tasks, and drops the in-flight answer', async () => {
        await addCounterparty('cp-1');
        await planner.planAll();
        expect(await closer.tryHandle(ctx, closedEvent('dept-1:1', 'completed'))).toBe('applied');
        expect(await closer.tryHandle(ctx, closedEvent('dept-1:1', 'completed'))).toBe('duplicate');
        expect(await closer.tryHandle(ctx, closedEvent('nope:1', 'completed'))).toBe('foreign');
        const [row] = await episodes();
        expect(row).toMatchObject({
            status: 'closed',
            closedOutcome: 'completed',
            sendStatus: 'idle',
        });
        await planner.planAll();
        expect((await episodes()).map(r => r.businessKey)).toEqual(['dept-1:1', 'dept-1:2']);
    });

    it('sends nothing while the type has no date or a future date, and a cleared date keeps open tasks', async () => {
        await addCounterparty('cp-1');
        await settings.setEnabledFrom(ctx, 'territory.unassigned', null);
        await planner.planAll();
        await settings.setEnabledFrom(ctx, 'territory.unassigned', '2999-01-01');
        await planner.planAll();
        expect(await episodes()).toHaveLength(0);
        await settings.setEnabledFrom(ctx, 'territory.unassigned', '2000-01-01');
        await planner.planAll();
        expect(await episodes()).toHaveLength(1);
        await settings.setEnabledFrom(ctx, 'territory.unassigned', null);
        await dataSource.query(`UPDATE counterparty SET "isActive" = false`);
        await planner.planAll();
        expect(await episodes()).toMatchObject([{ status: 'open', revision: 1 }]);
    });
});
