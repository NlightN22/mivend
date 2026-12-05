import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    NotificationTypeSetting,
    NotificationTypeSettingService,
} from '@mivend/plugin-notification';
import type { RangeGainFeedItem, RangeGainFeedService } from '@mivend/plugin-territories';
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
import { RangeGainTaskPlannerService } from '../../territory-task/range-gain-planner.service';
import { TerritoryTaskCloseHandler } from '../../territory-task/territory-task-close.handler';
import type { TerritoryTaskPlannerService } from '../../territory-task/territory-task-planner.service';
import { TerritoryTaskSenderService } from '../../territory-task/territory-task-sender.service';

// Real Postgres: the episodes of both list kinds of one person live side by side in one table.
let dataSource: DataSource;
let planner: RangeGainTaskPlannerService;
let sender: TerritoryTaskSenderService;
let closer: TerritoryTaskCloseHandler;
let settings: NotificationTypeSettingService;
let feed: RangeGainFeedItem[] = [];
const createActionTask = vi.fn();

const { schema, extra } = testSchemaOptions('external_range_gain_task');
const ctx = testRequestContext;
const ENTITIES = [NotificationTypeSetting, ExternalTerritoryTaskEpisode];
const item = (productCount: number): RangeGainFeedItem => ({
    territoryUuid: 'uuid-1',
    territoryName: 'Territory A',
    productCount,
    sampleProducts: ['Late bolt'],
});
const episodes = (): Promise<Array<Record<string, unknown>>> =>
    dataSource.query(
        `SELECT "taskKind", "businessKey", status, revision, "closedOutcome", "sendStatus"
           FROM external_territory_task_episode ORDER BY id`,
    );
const closedEvent = (businessKey: string, kind: string): string =>
    JSON.stringify({
        eventType: 'action-task.closed',
        payload: { kind, businessKey, outcome: 'completed' },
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
    const connection = createTestConnection(dataSource);
    const requestContextService = { create: async () => ctx };
    settings = new NotificationTypeSettingService(connection);
    planner = new RangeGainTaskPlannerService(
        connection,
        {
            recipients: async () => (feed.length ? ['erp-1'] : []),
            listForRecipient: async () => feed,
        } as unknown as RangeGainFeedService,
        settings,
        requestContextService as never,
        { instanceType: 'central', sourceId: 'mivend' },
    );
    sender = new TerritoryTaskSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        {} as TerritoryTaskPlannerService,
        planner,
        requestContextService as never,
    );
    closer = new TerritoryTaskCloseHandler(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE external_territory_task_episode, notification_type_setting RESTART IDENTITY',
    );
    await settings.register(ctx, 'territory.range-gain');
    await settings.setEnabledFrom(ctx, 'territory.range-gain', '2026-01-01');
    feed = [item(1)];
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
});

describe('territory.range-gain task', () => {
    it('queues one list per head, repeats nothing unchanged and closes it with an empty list', async () => {
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask.mock.calls[0][0]).toMatchObject({
            kind: 'territory.range-gain',
            businessKey: 'range-gain:erp-1:1',
            revision: 1,
            items: [expect.objectContaining({ productCount: 1 })],
        });
        expect(await planner.planAll()).toMatchObject({ queued: 0 });
        feed = [];
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask.mock.calls[1][0]).toMatchObject({ revision: 2, items: [] });
        expect(await episodes()).toEqual([
            expect.objectContaining({ status: 'closed', closedOutcome: 'auto-closed' }),
        ]);
    });

    it('is independent of the unassigned list of the same person', async () => {
        await dataSource.query(
            `INSERT INTO external_territory_task_episode (uuid, "subjectErpId", episode, "businessKey")
             VALUES (gen_random_uuid(), 'erp-1', 1, 'erp-1:1')`,
        );
        await planner.planAll();
        await closer.tryHandle(ctx, closedEvent('range-gain:erp-1:1', 'territory.unassigned'));
        expect((await episodes()).map(e => [e.businessKey, e.status])).toEqual([
            ['erp-1:1', 'open'],
            ['range-gain:erp-1:1', 'open'],
        ]);
        await expect(
            closer.tryHandle(ctx, closedEvent('range-gain:erp-1:1', 'territory.range-gain')),
        ).resolves.toBe('applied');
        expect((await episodes())[0].status).toBe('open');
        await planner.planAll();
        expect((await episodes()).at(-1)).toMatchObject({ businessKey: 'range-gain:erp-1:2' });
    });

    it('opens one episode when two planning passes run at once', async () => {
        await Promise.all([planner.planOne(ctx, 'erp-1'), planner.planOne(ctx, 'erp-1')]);
        expect(await episodes()).toEqual([
            expect.objectContaining({ businessKey: 'range-gain:erp-1:1', revision: 1 }),
        ]);
    });

    it('sends nothing before the notification type has a start date', async () => {
        await dataSource.query('TRUNCATE notification_type_setting');
        expect(await planner.planAll()).toEqual({ recipients: 0, queued: 0 });
    });
});
