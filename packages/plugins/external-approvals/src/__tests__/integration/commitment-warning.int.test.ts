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
import { CommitmentWarningFactsService } from '../../commitment-warning/commitment-warning-facts.service';
import { CommitmentWarningPlannerService } from '../../commitment-warning/commitment-warning-planner.service';
import { CommitmentWarningSenderService } from '../../commitment-warning/commitment-warning-sender.service';
import { ExternalCommitmentWarningTask } from '../../entities/external-commitment-warning-task.entity';

// Real Postgres: one warning task per commitment and period, concurrent planners queue one row, a failed send is retried.
const { schema, extra } = testSchemaOptions('external_commitment_warning');
const ctx = testRequestContext;
const NOW = new Date(2026, 11, 28, 12, 0, 0);
const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
// Real entities: the facts SQL must name their actual columns.
const ENTITIES = [
    Contract,
    ContractCommitment,
    Counterparty,
    Partner,
    PartnerCounterparty,
    ExternalCommitmentWarningTask,
];
const createActionTask = vi.fn();
let db: DataSource;
let planner: CommitmentWarningPlannerService;
let sender: CommitmentWarningSenderService;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_commitment_warning_task ORDER BY id`);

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
        `contract_commitment_fact (id serial primary key, "commitmentId" int unique, state varchar, "forecastRatio" numeric)`,
        `external_commitment_non_fulfilment_request (id serial primary key, "documentUuid" uuid, "periodEnd" date)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    const connection = createTestConnection(db);
    const requestContextService = { create: async () => ctx } as never;
    planner = new CommitmentWarningPlannerService(
        connection,
        new CommitmentWarningFactsService(connection),
        requestContextService,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    sender = new CommitmentWarningSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        requestContextService,
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    await db.query(
        `TRUNCATE external_commitment_warning_task, external_commitment_non_fulfilment_request, contract_commitment, contract, partner_counterparty, partner, counterparty, administrator, contract_commitment_fact RESTART IDENTITY CASCADE`,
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
        `INSERT INTO contract_commitment_fact ("commitmentId", state, "forecastRatio") VALUES (1, 'BEHIND', 0.8)`,
    );
});

const KEY = `${UUID}:2026-12-31`;
const setForecast = (ratio: number): Promise<unknown> =>
    db.query(`UPDATE contract_commitment_fact SET "forecastRatio" = $1`, [ratio]);
const tick = async (): Promise<void> => {
    await planner.planAll(NOW);
    await sender.processDue();
};

describe('commitment warning task', () => {
    it('two planners at once queue one row, and repeated runs add nothing', async () => {
        await Promise.all([planner.planAll(NOW), planner.planAll(NOW)]);
        await planner.planAll(NOW);
        expect(await rows()).toHaveLength(1);
        expect((await rows())[0]).toMatchObject({
            businessKey: KEY,
            ownerErpId: 'manager-1',
            revision: 1,
            sendStatus: 'queued',
        });
    });

    it('publishes once with the contract shape; a second pass has no external effect', async () => {
        await tick();
        await tick();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        expect(createActionTask.mock.calls[0][0]).toMatchObject({
            kind: 'commitment.warning',
            businessKey: KEY,
            revision: 1,
            assignee: { system: 'erp', id: 'manager-1' },
            commitmentWarning: {
                partnerName: 'Partner A',
                counterpartyName: 'Customer 123',
                projectedShortfallPercent: 20,
                periodEnd: '2026-12-31',
                commitmentId: UUID,
            },
        });
        expect(createActionTask.mock.calls[0][1]).toBe(`${KEY}:r1`);
    });

    it('does not warn before the last week or at a forecast of the target', async () => {
        await planner.planAll(new Date(2026, 11, 20, 12));
        await setForecast(1);
        await planner.planAll(NOW);
        expect(await rows()).toHaveLength(0);
    });

    it('keeps the warning when Work is down: the row stays queued and is retried', async () => {
        createActionTask.mockRejectedValueOnce(new Error('network'));
        await tick();
        expect((await rows())[0]).toMatchObject({ sendStatus: 'queued', retryCount: 1 });
        await db.query(
            `UPDATE external_commitment_warning_task SET "nextRetryAt" = now() - interval '1 minute'`,
        );
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect((await rows())[0]).toMatchObject({ sendStatus: 'idle', pendingBody: null });
    });

    it('updates on a change of a full point with a full payload, not below it', async () => {
        await tick();
        await setForecast(0.795);
        await tick();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        await setForecast(0.7);
        await tick();
        expect(createActionTask.mock.calls[1][0]).toMatchObject({
            revision: 2,
            commitmentWarning: { projectedShortfallPercent: 30, partnerName: 'Partner A' },
        });
    });

    it('closes with a higher revision when the forecast recovers, and does not reopen', async () => {
        await tick();
        await setForecast(1.05);
        await tick();
        expect(createActionTask.mock.calls[1][0]).toMatchObject({ revision: 2, closed: true });
        expect(createActionTask.mock.calls[1][0]).not.toHaveProperty('commitmentWarning');
        await setForecast(0.5);
        await tick();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect(await rows()).toHaveLength(1);
    });

    it('sends nothing more once a non-fulfilment request is filed for the period', async () => {
        await tick();
        await db.query(
            `INSERT INTO external_commitment_non_fulfilment_request ("documentUuid", "periodEnd") VALUES ($1, '2026-12-31')`,
            [UUID],
        );
        await setForecast(0.3);
        await tick();
        await setForecast(1.1);
        await tick();
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('closes a queued untried warning locally when a filing lands before the first send', async () => {
        await planner.planAll(NOW);
        await db.query(
            `INSERT INTO external_commitment_non_fulfilment_request ("documentUuid", "periodEnd") VALUES ($1, '2026-12-31')`,
            [UUID],
        );
        await sender.processDue();
        expect(createActionTask).not.toHaveBeenCalled();
        expect((await rows())[0]).toMatchObject({
            status: 'closed',
            closedOutcome: 'auto-closed',
            sendStatus: 'idle',
            pendingBody: null,
        });
    });

    it('closes the row on a 409 from Work and sends nothing more for it', async () => {
        await tick();
        await setForecast(0.7);
        createActionTask.mockResolvedValueOnce({ status: 409, body: { outcome: 'completed' } });
        await tick();
        expect((await rows())[0]).toMatchObject({
            status: 'closed',
            closedOutcome: 'completed',
            sendStatus: 'idle',
        });
        await setForecast(0.5);
        await tick();
        expect(createActionTask).toHaveBeenCalledTimes(2);
    });

    it('drops the answer when the revision moved while the call ran', async () => {
        await planner.planAll(NOW);
        createActionTask.mockImplementationOnce(async () => {
            await db.query(
                `UPDATE external_commitment_warning_task SET revision = 2, "sendStatus" = 'queued', "pendingBody" = '{}'::jsonb`,
            );
            return { status: 201, body: { state: 'open' } };
        });
        await sender.processDue();
        expect((await rows())[0]).toMatchObject({
            revision: 2,
            sendStatus: 'queued',
            lastSentAt: null,
        });
    });

    it('files nothing without a manager and for a terminated contract', async () => {
        await db.query(`UPDATE administrator SET "customFieldsErpid" = NULL`);
        await db.query(`UPDATE counterparty SET "managerErpId" = NULL`);
        await planner.planAll(NOW);
        expect(await rows()).toHaveLength(0);
        await db.query(`UPDATE administrator SET "customFieldsErpid" = 'manager-1'`);
        await db.query(`UPDATE contract SET "isActive" = false`);
        await planner.planAll(NOW);
        expect(await rows()).toHaveLength(0);
    });
});
