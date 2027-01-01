import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { CheckPolicy } from '@mivend/plugin-checks';
import { Contract, ContractFile, Counterparty } from '@mivend/plugin-counterparty';
import {
    NotificationTypeSetting,
    NotificationTypeSettingService,
} from '@mivend/plugin-notification';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { ExternalSignedCopyNoticeTask } from '../../entities/external-signed-copy-notice-task.entity';
import { SignedCopyNoticeCloseHandler } from '../../signed-copy-notice/signed-copy-notice-close.handler';
import { SignedCopyNoticeFactsService } from '../../signed-copy-notice/signed-copy-notice-facts.service';
import { SignedCopyNoticePlannerService } from '../../signed-copy-notice/signed-copy-notice-planner.service';
import { SignedCopyNoticeSenderService } from '../../signed-copy-notice/signed-copy-notice-sender.service';

@Entity('employee_manager')
class TestEmployeeManager {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', array: true, default: '{}' }) managerErpIds!: string[];
    @Column({ type: 'varchar', nullable: true }) absenceReason!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', default: false }) isDeleted!: boolean;
}

// Real Postgres: one reminder per (recipient, block date), counted from the contracts without a confirmed scan.
const { schema, extra } = testSchemaOptions('external_signed_copy_notice');
const ctx = testRequestContext;
const ENTITIES = [
    Contract,
    Counterparty,
    ContractFile,
    CheckPolicy,
    NotificationTypeSetting,
    TestEmployeeManager,
    ExternalSignedCopyNoticeTask,
];
const KIND = 'contract.signed-copy-block-soon';
const BLOCK = '2027-02-01';
const createActionTask = vi.fn();
let db: DataSource;
let settings: NotificationTypeSettingService;
let planner: SignedCopyNoticePlannerService;
let sender: SignedCopyNoticeSenderService;
let closer: SignedCopyNoticeCloseHandler;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_signed_copy_notice_task ORDER BY id`);
const sent = (): Array<Record<string, unknown>> => createActionTask.mock.calls.map(call => call[0]);
const pass = async (today: string): Promise<void> => {
    await planner.planAll(today);
    await sender.processDue();
};

async function addContract(
    counterpartyErpId: string,
    managerErpId: string | null,
    isActive = true,
): Promise<number> {
    const [{ id: cp }] = await db.query(
        `INSERT INTO counterparty ("erpId", "legalName", "shortName", "managerErpId", "isActive")
         VALUES ($1, $1, $1, $2, $3) RETURNING id`,
        [counterpartyErpId, managerErpId, isActive],
    );
    const [{ id }] = await db.query(
        `INSERT INTO contract (uuid, number, "counterpartyId", "organizationId", "priceTypeId", "contractKind", "contractType", "isActive", "isCustomerContract")
         VALUES (gen_random_uuid(), $1, $2::text, 'org', 'pt', 'sale', 'sale', true, true) RETURNING id`,
        [counterpartyErpId, cp],
    );
    return id;
}

const confirmScan = (contractId: number): Promise<unknown> =>
    db.query(
        `INSERT INTO contract_file (uuid, "contractId", kind, "fileName", "mimeType", "sizeBytes", "confirmedAt", "mismatchAcknowledged")
         VALUES (gen_random_uuid(), $1, 'scan', 'scan.pdf', 'application/pdf', 1, now(), false)`,
        [contractId],
    );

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
    await db.query(
        `CREATE TABLE administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
    );
    const connection = createTestConnection(db);
    const requestContextService = { create: async () => ctx } as never;
    settings = new NotificationTypeSettingService(connection);
    planner = new SignedCopyNoticePlannerService(
        connection,
        new SignedCopyNoticeFactsService(connection),
        settings,
        requestContextService,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    sender = new SignedCopyNoticeSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        requestContextService,
    );
    closer = new SignedCopyNoticeCloseHandler(connection);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    await db.query(
        `TRUNCATE external_signed_copy_notice_task, contract_file, contract, counterparty, check_policy, employee_manager, administrator RESTART IDENTITY`,
    );
    await settings.register(ctx, KIND);
    await settings.setEnabledFrom(ctx, KIND, '2000-01-01');
    await db.query(
        `INSERT INTO check_policy (uuid, "checkCode", stage, consequence, enabled, "blockFrom")
         VALUES (gen_random_uuid(), 'contract.signed-copy-required', 'pre-reserve', 'hard', true, $1)`,
        [BLOCK],
    );
    await db.query(
        `INSERT INTO employee_manager ("erpId", "managerErpIds", "absenceReason") VALUES ('head-1', '{}', 'EMPLOYEE_MANAGER_ABSENCE_REASON_ROOT_ROW'), ('manager-1', '{head-1}', NULL), ('manager-2', '{head-1}', NULL)`,
    );
});

describe('signed-copy reminder before the block', () => {
    it('opens one task per manager with the number of contracts, counting no confirmed ones', async () => {
        await addContract('c1', 'manager-1');
        await addContract('c2', 'manager-1');
        const confirmed = await addContract('c3', 'manager-1');
        await confirmScan(confirmed);
        await addContract('c4', 'manager-2');
        await pass('2027-01-20');
        const bodies = sent().sort((a, b) =>
            String(a.businessKey).localeCompare(String(b.businessKey)),
        );
        expect(bodies).toHaveLength(2);
        expect(bodies[0]).toMatchObject({
            kind: KIND,
            businessKey: `manager-1:${BLOCK}`,
            revision: 1,
            assignee: { system: 'erp', id: 'manager-1' },
            signedCopyNotice: { blockFrom: BLOCK, contractCount: 2 },
        });
        expect(bodies[1]).toMatchObject({ signedCopyNotice: { contractCount: 1 } });
    });

    it('plans nothing and reports an error when the manager address is not https', async () => {
        await addContract('c1', 'manager-1');
        const connection = createTestConnection(db);
        const noUrl = new SignedCopyNoticePlannerService(
            connection,
            new SignedCopyNoticeFactsService(connection),
            settings,
            { create: async () => ctx } as never,
            {
                instanceType: 'central',
                sourceId: 'mivend',
                managerPublicUrl: 'http://plain.example.com',
            },
        );
        expect(await noUrl.planAll('2027-01-20')).toMatchObject({ skipped: true });
        expect(await rows()).toHaveLength(0);
    });

    it('sends nothing before the window, on the block day, or without a schedule date', async () => {
        await addContract('c1', 'manager-1');
        await pass('2027-01-17');
        await pass(BLOCK);
        expect(await rows()).toHaveLength(0);
        await db.query(`UPDATE check_policy SET "blockFrom" = NULL`);
        await pass('2027-01-20');
        await db.query(`UPDATE check_policy SET "blockFrom" = $1, enabled = false`, [BLOCK]);
        await pass('2027-01-20');
        expect(await rows()).toHaveLength(0);
        expect(createActionTask).not.toHaveBeenCalled();
    });

    it('sends nothing while the notification type has no enabling date', async () => {
        await addContract('c1', 'manager-1');
        await settings.setEnabledFrom(ctx, KIND, null);
        await pass('2027-01-20');
        expect(await rows()).toHaveLength(0);
    });

    it('is idempotent: repeated and concurrent passes give one task and one delivery', async () => {
        await addContract('c1', 'manager-1');
        await Promise.all([1, 2, 3].map(() => planner.planAll('2027-01-20')));
        await Promise.all([sender.processDue(), sender.processDue()]);
        await pass('2027-01-21');
        expect(await rows()).toHaveLength(1);
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('routes a switched-off manager to the head and a counterparty without a manager to the top', async () => {
        await db.query(
            `UPDATE employee_manager SET "isActive" = false WHERE "erpId" = 'manager-2'`,
        );
        await addContract('c1', 'manager-2');
        await addContract('c2', null);
        await pass('2027-01-20');
        expect(sent()).toHaveLength(1);
        expect(sent()[0]).toMatchObject({
            assignee: { id: 'head-1' },
            signedCopyNotice: { contractCount: 2 },
        });
    });

    it('closes the reminder when the last contract is confirmed, and never reopens the pair', async () => {
        const id = await addContract('c1', 'manager-1');
        await pass('2027-01-20');
        await confirmScan(id);
        await pass('2027-01-21');
        expect(sent()[1]).toMatchObject({ closed: true, revision: 2 });
        await db.query(`DELETE FROM contract_file`);
        await pass('2027-01-22');
        expect(createActionTask).toHaveBeenCalledTimes(2);
    });

    it('closes an open reminder once the block date has come', async () => {
        await addContract('c1', 'manager-1');
        await pass('2027-01-20');
        await pass(BLOCK);
        expect(sent()[1]).toMatchObject({ closed: true });
    });

    it('does not count an inactive contract or one of an inactive counterparty', async () => {
        await addContract('c1', 'manager-1');
        await db.query(`UPDATE contract SET "isActive" = false`);
        await addContract('c2', 'manager-1', false);
        await pass('2027-01-20');
        expect(await rows()).toHaveLength(0);
    });

    it('retries a failed send with the same body and key', async () => {
        await addContract('c1', 'manager-1');
        createActionTask.mockRejectedValueOnce(new Error('network'));
        await pass('2027-01-20');
        await db.query(
            `UPDATE external_signed_copy_notice_task SET "nextRetryAt" = now() - interval '1 minute'`,
        );
        await sender.processDue();
        expect(createActionTask.mock.calls[1]).toEqual(createActionTask.mock.calls[0]);
        expect((await rows())[0]).toMatchObject({ sendStatus: 'idle', status: 'open' });
    });

    it('marks the pair closed on a Work closing message and ignores a foreign key', async () => {
        await addContract('c1', 'manager-1');
        await pass('2027-01-20');
        const message = (businessKey: string): string =>
            JSON.stringify({
                eventType: 'action-task.closed',
                payload: { kind: KIND, businessKey, outcome: 'not-needed' },
            });
        expect(await closer.tryHandle(ctx, message('nobody:2027-02-01'))).toBe('foreign');
        expect(await closer.tryHandle(ctx, message(`manager-1:${BLOCK}`))).toBe('applied');
        expect(await closer.tryHandle(ctx, message(`manager-1:${BLOCK}`))).toBe('duplicate');
        await pass('2027-01-21');
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });
});
