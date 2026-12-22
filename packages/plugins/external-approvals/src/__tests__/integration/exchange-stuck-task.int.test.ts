import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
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
import type { ExchangeStuckFact } from '../../exchange-stuck/exchange-stuck-body';
import {
    ExchangeStuckTaskService,
    UPDATE_THROTTLE_MS,
} from '../../exchange-stuck/exchange-stuck-task.service';
import { TerritoryTaskCloseHandler } from '../../territory-task/territory-task-close.handler';
import type { TerritoryTaskPlannerService } from '../../territory-task/territory-task-planner.service';
import type { RangeGainTaskPlannerService } from '../../territory-task/range-gain-planner.service';
import { TerritoryTaskSenderService } from '../../territory-task/territory-task-sender.service';

// Real Postgres: episodes, revisions, the send outbox and the person's close in one table.
let dataSource: DataSource;
let service: ExchangeStuckTaskService;
let sender: TerritoryTaskSenderService;
let closer: TerritoryTaskCloseHandler;
const createActionTask = vi.fn();

const { schema, extra } = testSchemaOptions('external_exchange_stuck_task');
const ctx = testRequestContext;
const ID = 'outbox:OrderSubmitted';
const fact = (over: Partial<ExchangeStuckFact> = {}): ExchangeStuckFact => ({
    subjectType: 'outbox',
    name: 'OrderSubmitted',
    stuckCount: 2,
    maxRetryCount: 6,
    oldestAgeMinutes: 40,
    lastError: 'broker down',
    ...over,
});
const NOW = new Date();
const DAY = NOW.toISOString().slice(0, 10);
const NEXT_DAY = new Date(NOW.getTime() + 24 * 3_600_000);
const nextDayKey = NEXT_DAY.toISOString().slice(0, 10);
const rows = (): Promise<Array<Record<string, unknown>>> =>
    dataSource.query(
        `SELECT "businessKey", status, revision, "closedOutcome", "sendStatus"
           FROM external_territory_task_episode WHERE "taskKind" = 'exchange.stuck-row' ORDER BY id`,
    );
const sent = (n: number): Record<string, unknown> => createActionTask.mock.calls[n][0];
const closedEvent = (businessKey: string, outcome: string): string =>
    JSON.stringify({
        eventType: 'action-task.closed',
        payload: { kind: 'exchange.stuck-row', businessKey, outcome },
    });

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [ExternalTerritoryTaskEpisode]);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ExternalTerritoryTaskEpisode],
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    const requestContextService = { create: async () => ctx };
    service = new ExchangeStuckTaskService(connection, requestContextService as never, {
        instanceType: 'central',
        sourceId: 'mivend',
        managerPublicUrl: 'https://manager.example.com',
    });
    sender = new TerritoryTaskSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        {} as TerritoryTaskPlannerService,
        {} as RangeGainTaskPlannerService,
        requestContextService as never,
    );
    closer = new TerritoryTaskCloseHandler(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE external_territory_task_episode RESTART IDENTITY');
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
});

describe('exchange.stuck-row task', () => {
    it('opens one task per episode, sends an update only on a change, then closes it', async () => {
        const t0 = NOW;
        await service.planOne(ctx, ID, fact(), t0);
        await sender.processDue();
        expect(sent(0)).toMatchObject({
            kind: 'exchange.stuck-row',
            businessKey: `outbox:OrderSubmitted:${DAY}`,
            revision: 1,
            documentUrl: 'https://manager.example.com/settings/integration-health',
        });
        expect(sent(0)).not.toHaveProperty('assignee');

        expect(await service.planOne(ctx, ID, fact({ maxRetryCount: 9 }), t0)).toBe(false);
        const later = new Date(t0.getTime() + UPDATE_THROTTLE_MS + 60_000);
        expect(await service.planOne(ctx, ID, fact({ stuckCount: 5 }), later)).toBe(true);
        await sender.processDue();
        expect(sent(1)).toMatchObject({
            businessKey: `outbox:OrderSubmitted:${DAY}`,
            revision: 2,
        });

        await service.planOne(ctx, ID, null, later);
        await sender.processDue();
        expect(sent(2)).toMatchObject({ revision: 3, closed: true });
        expect(await rows()).toEqual([
            expect.objectContaining({ status: 'closed', closedOutcome: 'auto-closed' }),
        ]);
    });

    it('holds an update back inside the throttle window and does not resend the same revision', async () => {
        const t0 = NOW;
        await service.planOne(ctx, ID, fact(), t0);
        await sender.processDue();
        expect(await service.planOne(ctx, ID, fact({ stuckCount: 9 }), t0)).toBe(false);
        expect(await sender.processDue()).toEqual({ claimed: 0 });
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('starts a new episode under a new key after a person completed the task', async () => {
        await service.planOne(ctx, ID, fact(), NOW);
        await sender.processDue();
        await expect(
            closer.tryHandle(ctx, closedEvent(`outbox:OrderSubmitted:${DAY}`, 'not-needed')),
        ).resolves.toBe('applied');
        expect(await service.planOne(ctx, ID, fact(), NOW)).toBe(false);
        expect(await service.planOne(ctx, ID, fact(), NEXT_DAY)).toBe(true);
        await sender.processDue();
        expect(sent(1)).toMatchObject({
            businessKey: `outbox:OrderSubmitted:${nextDayKey}`,
            revision: 1,
        });
    });

    it('leaves a request in flight alone and closes it with the next pass after the send', async () => {
        await service.planOne(ctx, ID, fact(), NOW);
        expect(await service.planOne(ctx, ID, null, NOW)).toBe(false);
        await sender.processDue();
        expect(await service.planOne(ctx, ID, null, NOW)).toBe(true);
        await sender.processDue();
        expect(sent(1)).toMatchObject({ revision: 2, closed: true });
    });

    it('creates exactly one episode when two passes race', async () => {
        const now = NOW;
        await Promise.all([
            service.planOne(ctx, ID, fact(), now),
            service.planOne(ctx, ID, fact(), now),
        ]);
        await sender.processDue();
        expect(await rows()).toHaveLength(1);
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('keeps the episodes of two types apart', async () => {
        const now = NOW;
        await service.planOne(ctx, ID, fact(), now);
        await service.planOne(
            ctx,
            'inbox:product',
            fact({ subjectType: 'inbox', name: 'product' }),
            now,
        );
        expect((await rows()).map(r => r.businessKey)).toEqual([
            `outbox:OrderSubmitted:${DAY}`,
            `inbox:product:${DAY}`,
        ]);
    });
});
