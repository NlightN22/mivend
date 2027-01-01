import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    Contract,
    ContractCloserService,
    ContractSettingsService,
    Counterparty,
} from '@mivend/plugin-counterparty';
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
import { ContractTermCloseHandler } from '../../contract-term/contract-term-close.handler';
import { ContractTermFactsService } from '../../contract-term/contract-term-facts.service';
import { ContractTermPlannerService } from '../../contract-term/contract-term-planner.service';
import { ContractTermSenderService } from '../../contract-term/contract-term-sender.service';
import { ContractTermTaskStore } from '../../contract-term/contract-term-task.store';
import { ExternalContractTermTask } from '../../entities/external-contract-term-task.entity';

// Real Postgres: one task per contract term, publishing twice has one external effect, a threshold raises the revision.
const { schema, extra } = testSchemaOptions('external_contract_term');
const ctx = testRequestContext;
// Real counterparty and contract entities: the facts SQL must name their actual columns.
const ENTITIES = [Contract, Counterparty, ExternalContractTermTask];
const createActionTask = vi.fn();
let db: DataSource;
let planner: ContractTermPlannerService;
let sender: ContractTermSenderService;
let closer: ContractTermCloseHandler;
let reminderDays: number[] | undefined;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_contract_term_task ORDER BY id`);
const sent = (): Array<Record<string, unknown>> => createActionTask.mock.calls.map(call => call[0]);
const set = (assignment: string): Promise<unknown> => db.query(`UPDATE contract SET ${assignment}`);
const pass = async (today: string): Promise<void> => {
    await planner.planAll(today);
    await sender.processDue();
};

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await db.initialize();
    for (const table of [
        `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
        `partner (id serial primary key, uuid uuid, number varchar, name varchar)`,
        `partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validTo" date)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    const connection = createTestConnection(db);
    const requestContextService = { create: async () => ctx } as never;
    const store = new ContractTermTaskStore(connection);
    planner = new ContractTermPlannerService(
        connection,
        new ContractTermFactsService(connection),
        store,
        new ContractCloserService(connection, {} as never),
        new ContractSettingsService({
            getSettings: async () => ({ customFields: { contractReminderDays: reminderDays } }),
        } as never),
        requestContextService,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    sender = new ContractTermSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        requestContextService,
    );
    closer = new ContractTermCloseHandler(connection);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    reminderDays = undefined;
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    await db.query(
        `TRUNCATE external_contract_term_task, contract, counterparty, administrator, partner, partner_counterparty RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('manager-1')`);
    await db.query(
        `INSERT INTO counterparty ("erpId", "legalName", "shortName", "assignedManagerId") VALUES ('customer-123', 'Customer 123', 'C123', '1')`,
    );
    await db.query(
        `INSERT INTO contract (uuid, number, "counterpartyId", "organizationId", "priceTypeId", "contractKind", "contractType", "validFrom", "validTo")
         VALUES (gen_random_uuid(), '3', '1', 'org', 'pt', 'sale', 'sale', '2026-01-01', '2026-12-31')`,
    );
});

const close = (businessKey: unknown, outcome: string): string =>
    JSON.stringify({
        eventType: 'action-task.closed',
        payload: { kind: 'contract.expiry', businessKey, outcome },
    });

describe('contract term tasks', () => {
    it('opens nothing before the first threshold and one task once it is reached', async () => {
        await pass('2026-12-16');
        expect(await rows()).toHaveLength(0);
        await pass('2026-12-17');
        await pass('2026-12-18');
        expect(createActionTask).toHaveBeenCalledTimes(1);
        expect(sent()[0]).toMatchObject({
            kind: 'contract.expiry',
            revision: 1,
            assignee: { system: 'erp', id: 'manager-1' },
            contractExpiry: {
                counterparty: { name: 'Customer 123', erpId: 'customer-123' },
                mode: 'no-renewal',
                daysLeft: 14,
                endDate: '2026-12-31',
            },
        });
    });

    it('concurrent planners and senders publish one task once', async () => {
        await Promise.all([1, 2, 3].map(() => planner.planAll('2026-12-20')));
        await Promise.all([sender.processDue(), sender.processDue()]);
        expect(await rows()).toHaveLength(1);
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('raises the revision at the next threshold and keeps the first assignee', async () => {
        await pass('2026-12-17');
        await db.query(`UPDATE administrator SET "customFieldsErpid" = 'manager-2'`);
        await pass('2026-12-24');
        await pass('2026-12-25');
        expect(sent().map(body => body.revision)).toEqual([1, 2]);
        expect(sent()[1]).toMatchObject({ assignee: { id: 'manager-1' } });
        expect(createActionTask.mock.calls[0][1]).not.toBe(createActionTask.mock.calls[1][1]);
    });

    it('takes the thresholds from the settings', async () => {
        reminderDays = [40];
        await pass('2026-11-25');
        expect(createActionTask).toHaveBeenCalledTimes(1);
        await db.query(`TRUNCATE external_contract_term_task`);
        reminderDays = [];
        await pass('2026-12-30');
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('retries a failed send with the same body and key', async () => {
        createActionTask.mockRejectedValueOnce(new Error('network'));
        await pass('2026-12-20');
        expect((await rows())[0]).toMatchObject({ sendStatus: 'queued', retryCount: 1 });
        await db.query(
            `UPDATE external_contract_term_task SET "nextRetryAt" = now() - interval '1 minute'`,
        );
        await sender.processDue();
        expect(createActionTask.mock.calls[1]).toEqual(createActionTask.mock.calls[0]);
        expect((await rows())[0]).toMatchObject({ sendStatus: 'idle', status: 'open' });
    });

    it('closes the task of an extended term and opens one for the new term', async () => {
        await pass('2026-12-20');
        await set(`"validTo" = '2027-01-05'`);
        await pass('2026-12-28');
        expect(sent()[1]).toMatchObject({ closed: true, revision: 2 });
        await pass('2026-12-28');
        expect(sent()[2]).toMatchObject({ kind: 'contract.expiry', revision: 1 });
        expect(sent()[2].businessKey).not.toBe(sent()[0].businessKey);
    });

    it('does not reopen a term the manager ended, however many thresholds follow', async () => {
        await pass('2026-12-17');
        const [{ businessKey }] = await rows();
        expect(await closer.tryHandle(ctx, close(businessKey, 'not-needed'))).toBe('applied');
        expect(await closer.tryHandle(ctx, close(businessKey, 'not-needed'))).toBe('duplicate');
        await pass('2026-12-26');
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('opens a new episode when a withdrawn term comes back', async () => {
        await pass('2026-12-20');
        await set(`"isActive" = false`);
        await pass('2026-12-20');
        await set(`"isActive" = true`);
        await pass('2026-12-21');
        expect(String(sent()[2].businessKey)).toBe(`${String(sent()[0].businessKey)}:2`);
    });

    it('replaces the reminder with the blocked task after the end, and closes it once finished', async () => {
        await pass('2026-12-30');
        await set(`"closeBlockers" = '{open-debt}'`);
        await pass('2027-01-01');
        expect(sent()[1]).toMatchObject({ kind: 'contract.expiry', closed: true });
        expect(sent()[2]).toMatchObject({
            kind: 'contract.closing-blocked',
            contractClosingBlocked: {
                reasons: [{ code: 'open-debt', title: 'Есть непогашенная задолженность' }],
            },
        });
        await set(`"closeBlockers" = '{open-debt,open-documents}'`);
        await pass('2027-01-02');
        expect(sent()[3]).toMatchObject({ kind: 'contract.closing-blocked', revision: 2 });
        await set(`"finishedOn" = "validTo", "closeBlockers" = NULL`);
        await pass('2027-01-03');
        expect(sent()[4]).toMatchObject({ kind: 'contract.closing-blocked', closed: true });
        await pass('2027-01-04');
        expect(createActionTask).toHaveBeenCalledTimes(5);
    });

    it('sends nothing for a contract whose counterparty has no manager', async () => {
        await db.query(`UPDATE counterparty SET "assignedManagerId" = NULL`);
        await pass('2026-12-20');
        expect(await rows()).toHaveLength(0);
    });
});
