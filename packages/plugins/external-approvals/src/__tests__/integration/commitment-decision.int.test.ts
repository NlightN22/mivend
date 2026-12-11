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
import { CommitmentDecisionCloseHandler } from '../../commitment-decision/commitment-decision-close.handler';
import { CommitmentDecisionFactsService } from '../../commitment-decision/commitment-decision-facts.service';
import { CommitmentDecisionPlannerService } from '../../commitment-decision/commitment-decision-planner.service';
import { CommitmentDecisionSenderService } from '../../commitment-decision/commitment-decision-sender.service';
import { ExternalCommitmentDecisionTask } from '../../entities/external-commitment-decision-task.entity';

// Real Postgres: one task per commitment, publishing twice has one external effect, a failed send is retried, the decision closes it.
const { schema, extra } = testSchemaOptions('external_commitment_decision');
const ctx = testRequestContext;
const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const createActionTask = vi.fn();
let db: DataSource;
let planner: CommitmentDecisionPlannerService;
let sender: CommitmentDecisionSenderService;
let closer: CommitmentDecisionCloseHandler;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_commitment_decision_task ORDER BY id`);

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [ExternalCommitmentDecisionTask]);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ExternalCommitmentDecisionTask],
        synchronize: true,
    });
    await db.initialize();
    for (const table of [
        `contract_commitment (id serial primary key, uuid uuid, number varchar, "contractId" int, kind varchar, target numeric, "validFrom" date, "validTo" date, "isActive" boolean default true)`,
        `contract (id serial primary key, uuid uuid, number varchar, "counterpartyId" varchar, currency varchar, "validFrom" date, "validTo" date, "isActive" boolean default true)`,
        `counterparty (id serial primary key, uuid uuid, name varchar, "assignedManagerId" varchar, "managerErpId" varchar, "isActive" boolean default true)`,
        `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
        `contract_commitment_fact (id serial primary key, "commitmentId" int unique, unreachable boolean default false, ratio numeric, consumed numeric, "planToDate" numeric, "paceRequired" numeric, "paceActual" numeric, "decisionResolution" varchar, "decisionReason" text)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    const connection = createTestConnection(db);
    const requestContextService = { create: async () => ctx } as never;
    planner = new CommitmentDecisionPlannerService(
        connection,
        new CommitmentDecisionFactsService(connection),
        requestContextService,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    sender = new CommitmentDecisionSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        requestContextService,
    );
    closer = new CommitmentDecisionCloseHandler(connection);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    await db.query(
        `TRUNCATE external_commitment_decision_task, contract_commitment, contract, counterparty, administrator, contract_commitment_fact RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('manager-1')`);
    await db.query(
        `INSERT INTO counterparty (uuid, name, "assignedManagerId") VALUES (gen_random_uuid(), 'Customer 123', '1')`,
    );
    await db.query(
        `INSERT INTO contract (uuid, number, "counterpartyId", currency, "validFrom", "validTo") VALUES (gen_random_uuid(), '3', '1', 'RUB', '2026-01-01', '2026-12-31')`,
    );
    await db.query(
        `INSERT INTO contract_commitment (uuid, number, "contractId", kind, target) VALUES ($1, '7', 1, 'amount', 1000000)`,
        [UUID],
    );
    await db.query(
        `INSERT INTO contract_commitment_fact ("commitmentId", unreachable, ratio, consumed, "planToDate", "paceRequired", "paceActual") VALUES (1, true, 0.25, 50000, 200000, 4000, 100)`,
    );
});

describe('commitment decision task', () => {
    it('queues one task for an unreachable commitment however often the planner runs', async () => {
        await planner.planAll();
        await planner.planAll();
        expect(await rows()).toHaveLength(1);
        expect((await rows())[0]).toMatchObject({
            businessKey: UUID,
            ownerErpId: 'manager-1',
            revision: 1,
            sendStatus: 'queued',
        });
    });

    it('publishes once: a second planner and sender pass has no external effect', async () => {
        await planner.planAll();
        await sender.processDue();
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        expect(createActionTask.mock.calls[0][0]).toMatchObject({
            kind: 'contract.commitment-decision',
            businessKey: UUID,
            assignee: { system: 'erp', id: 'manager-1' },
        });
        expect((await rows())[0]).toMatchObject({
            sendStatus: 'idle',
            status: 'open',
            pendingBody: null,
        });
    });

    it('two senders at once publish the claimed row once', async () => {
        await planner.planAll();
        await Promise.all([sender.processDue(), sender.processDue()]);
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('keeps the decision when Work is down: the row stays queued and is retried', async () => {
        createActionTask.mockRejectedValueOnce(new Error('network'));
        await planner.planAll();
        await sender.processDue();
        const [row] = await rows();
        expect(row).toMatchObject({ sendStatus: 'queued', retryCount: 1 });
        expect(row.pendingBody).not.toBeNull();
        await db.query(`UPDATE external_commitment_decision_task SET "nextRetryAt" = now()`);
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect((await rows())[0]).toMatchObject({
            sendStatus: 'idle',
            lastSentAt: expect.any(Date),
        });
    });

    it('closes the open task with a higher revision and the recorded resolution', async () => {
        await planner.planAll();
        await sender.processDue();
        await db.query(
            `UPDATE contract_commitment_fact SET "decisionResolution" = 'kept', "decisionReason" = 'client pays upfront'`,
        );
        await planner.planAll();
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect(createActionTask.mock.calls[1][0]).toMatchObject({
            businessKey: UUID,
            revision: 2,
            closed: true,
            resolution: 'kept',
            reason: 'client pays upfront',
        });
        expect((await rows())[0]).toMatchObject({ sendStatus: 'idle' });
    });

    it('closes without a resolution when the commitment is no longer unreachable, and does not reopen', async () => {
        await planner.planAll();
        await sender.processDue();
        await db.query(`UPDATE contract_commitment_fact SET unreachable = false`);
        await planner.planAll();
        await sender.processDue();
        expect(createActionTask.mock.calls[1][0]).toMatchObject({ revision: 2, closed: true });
        expect(createActionTask.mock.calls[1][0]).not.toHaveProperty('resolution');
        await db.query(`UPDATE contract_commitment_fact SET unreachable = true`);
        await planner.planAll();
        expect(await rows()).toHaveLength(1);
    });

    it('does not queue a task for a decided or terminated commitment', async () => {
        await db.query(`UPDATE contract_commitment_fact SET "decisionResolution" = 'terminated'`);
        await planner.planAll();
        await db.query(`UPDATE contract_commitment_fact SET "decisionResolution" = NULL`);
        await db.query(`UPDATE contract SET "isActive" = false`);
        await planner.planAll();
        expect(await rows()).toHaveLength(0);
    });

    it('marks the row closed on the closed event, once', async () => {
        await planner.planAll();
        await sender.processDue();
        const event = JSON.stringify({
            eventType: 'action-task.closed',
            payload: {
                kind: 'contract.commitment-decision',
                businessKey: UUID,
                outcome: 'completed',
            },
        });
        expect(await closer.tryHandle(ctx, event)).toBe('applied');
        expect(await closer.tryHandle(ctx, event)).toBe('duplicate');
        expect((await rows())[0]).toMatchObject({ status: 'closed', closedOutcome: 'completed' });
    });
});
