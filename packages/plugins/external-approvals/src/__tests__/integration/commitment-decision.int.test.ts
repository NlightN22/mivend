import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { Contract, ContractCommitment, Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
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
// Real entities: the facts SQL must name their actual columns.
const ENTITIES = [
    Contract,
    ContractCommitment,
    Counterparty,
    Partner,
    PartnerCounterparty,
    ExternalCommitmentDecisionTask,
];
const createActionTask = vi.fn();
let db: DataSource;
let planner: CommitmentDecisionPlannerService;
let sender: CommitmentDecisionSenderService;
let closer: CommitmentDecisionCloseHandler;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_commitment_decision_task ORDER BY id`);

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
    });
    await db.initialize();
    await db.query('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public');
    await db.synchronize();
    for (const table of [
        `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
        `contract_commitment_fact (id serial primary key, "commitmentId" int unique, unreachable boolean default false, ratio numeric, consumed numeric, "planToDate" numeric, "paceRequired" numeric, "paceActual" numeric, "decisionResolution" varchar, "decisionReason" text, "leftOut" jsonb)`,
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
        `TRUNCATE external_commitment_decision_task, contract_commitment, contract, partner_counterparty, partner, counterparty, administrator, contract_commitment_fact RESTART IDENTITY CASCADE`,
    );
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('manager-1')`);
    await db.getRepository(Counterparty).save({
        erpId: 'cp-1',
        legalName: 'Customer 123 LLC',
        shortName: 'Customer 123',
        assignedManagerId: '1',
    });
    await db
        .getRepository(Partner)
        .save({ uuid: randomUUID(), number: '9000001', name: 'Partner A' } as never);
    await db
        .getRepository(PartnerCounterparty)
        .insert({ partnerId: 1, counterpartyId: 1, validFrom: '2026-01-01' });
    await db.getRepository(Contract).save({
        uuid: randomUUID(),
        number: '3',
        counterpartyId: '1',
        currency: 'RUB',
        organizationId: 'org-1',
        priceTypeId: 'pt-1',
        contractKind: 'customer',
        contractType: 'sale',
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
    } as never);
    await db.getRepository(ContractCommitment).save({
        uuid: UUID,
        number: '7',
        contractId: 1,
        kind: 'amount',
        target: '1000000',
        scope: 'all',
        mode: 'total',
    } as never);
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
        const [{ uuid: partnerUuid }] = await db.query(`SELECT uuid FROM partner`);
        expect(createActionTask).toHaveBeenCalledTimes(1);
        expect(createActionTask.mock.calls[0][0]).toMatchObject({
            kind: 'contract.commitment-decision',
            businessKey: UUID,
            assignee: { system: 'erp', id: 'manager-1' },
            commitmentDecision: { counterpartyName: 'Customer 123', counterpartyId: partnerUuid },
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
        await db.query(
            `UPDATE external_commitment_decision_task SET "nextRetryAt" = now() - interval '1 minute'`,
        );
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

    it('sends nothing for a counterparty outside any partner: Work requires the id', async () => {
        await db.query(`DELETE FROM partner_counterparty`);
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
