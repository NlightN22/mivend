import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { PartnerDeactivationService, PartnerEmptyPort } from '@mivend/plugin-partners';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { ExternalPartnerEmptyTask } from '../../entities/external-partner-empty-task.entity';
import { PartnerEmptyCloseHandler } from '../../partner-empty/partner-empty-close.handler';
import { PartnerEmptyHangService } from '../../partner-empty/partner-empty-hang.service';
import { PartnerEmptySenderService } from '../../partner-empty/partner-empty-sender.service';
import { PartnerEmptyService } from '../../partner-empty/partner-empty.service';

// Real Postgres: the hang-on SQL, one decision per partner under the unlink lock, one external effect per key.
const { schema, extra } = testSchemaOptions('external_partner_empty');
const ctx = testRequestContext;
const createActionTask = vi.fn();
let db: DataSource;
let empty: PartnerEmptyService;
let sender: PartnerEmptySenderService;
let closer: PartnerEmptyCloseHandler;
let hang: PartnerEmptyHangService;
let puuid: string;

const TABLES = [
    `partner (id serial primary key, uuid uuid default gen_random_uuid(), number varchar, name varchar, status varchar default 'active', "retiredIntoPartnerId" int, "updatedAt" timestamp default now())`,
    `partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    `counterparty (id serial primary key, "isActive" boolean default true)`,
    `partner_structure_log (id serial primary key, operation varchar, reason varchar, "partnerIds" int[], "counterpartyIds" int[])`,
    `staff_position (id serial primary key, "administratorId" varchar)`,
    `partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
    `partner_territory_member (id serial primary key, "partnerId" int, "territoryId" int, "channelId" int, kind varchar, "validFrom" date, "validTo" date)`,
    `territory (id serial primary key, "headAdministratorId" varchar)`,
    `territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
    `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
    `rebate_agreement (id serial primary key, uuid uuid default gen_random_uuid(), number varchar, "partnerUuid" uuid, status varchar)`,
    `rebate_program (id serial primary key, uuid uuid default gen_random_uuid(), version int default 1, number varchar, status varchar)`,
    `rebate_program_participation (id serial primary key, "programUuid" uuid, "programVersion" int, "partnerUuid" uuid, status varchar)`,
    `rebate_settlement (id serial primary key, "agreementUuid" uuid, status varchar, "erpTransferStatus" varchar)`,
    `partner_commitment (id serial primary key, number varchar, "partnerId" int, status varchar, "validTo" date)`,
    `settlement_balance (id serial primary key, "counterpartyId" varchar, currency varchar, "closingBalance" bigint, "isDeleted" boolean default false)`,
    `"order" (id serial primary key, "customerId" int, "customFieldsCounterpartyid" varchar, "orderPlacedAt" timestamp, state varchar)`,
    `customer (id serial primary key, "customFieldsCounterpartyid" varchar, "deletedAt" timestamp)`,
    `proforma_invoice (id serial primary key, "counterpartyId" int, status varchar)`,
];

const tasks = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_partner_empty_task ORDER BY id`);
const logs = (operation: string): Promise<unknown[]> =>
    db.query(`SELECT * FROM partner_structure_log WHERE operation = $1`, [operation]);
const status = async (): Promise<string> =>
    (await db.query(`SELECT status FROM partner WHERE id = 1`))[0].status;
const evaluate = (allowTask = true, dryRun = false): ReturnType<PartnerEmptyService['evaluate']> =>
    empty.evaluate(ctx, 1, { dryRun, allowTask });
const hangOrder = (): Promise<unknown> =>
    db.query(
        `INSERT INTO "order" ("customerId", "customFieldsCounterpartyid", "orderPlacedAt", state) VALUES (1, '1', now(), 'PaymentSettled')`,
    );
const closedEvent = (key: string, resolution = 'closed'): string =>
    JSON.stringify({
        eventType: 'action-task.closed',
        payload: {
            kind: 'partner.no-counterparties',
            businessKey: key,
            outcome: 'completed',
            resolution,
        },
    });

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [ExternalPartnerEmptyTask]);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ExternalPartnerEmptyTask],
        synchronize: true,
    });
    await db.initialize();
    for (const table of TABLES) await db.query(`CREATE TABLE ${table}`);
    const connection = createTestConnection(db);
    const log = {
        record: async (
            c: unknown,
            input: { operation: string; reason: string; partnerIds: number[] },
        ) =>
            connection
                .getRepository(c as never, 'Channel')
                .query(
                    `INSERT INTO partner_structure_log (operation, reason, "partnerIds", "counterpartyIds") VALUES ($1, $2, $3, '{}')`,
                    [input.operation, input.reason, input.partnerIds],
                ),
    };
    hang = new PartnerEmptyHangService(connection);
    const port = new PartnerEmptyPort();
    empty = new PartnerEmptyService(
        connection,
        hang,
        new PartnerDeactivationService(connection, log as never),
        port,
        { instanceType: 'central', sourceId: 'mivend' },
    );
    empty.onModuleInit();
    const requestContextService = { create: async () => ctx } as never;
    sender = new PartnerEmptySenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        requestContextService,
    );
    closer = new PartnerEmptyCloseHandler(connection, port);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    await db.query(
        `TRUNCATE external_partner_empty_task, partner, partner_counterparty, counterparty, partner_structure_log, staff_position, partner_owner_assignment, partner_territory_member, territory, territory_assignee, administrator, rebate_agreement, rebate_program, rebate_program_participation, rebate_settlement, partner_commitment, settlement_balance, "order", customer, proforma_invoice RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('manager-1')`);
    await db.query(`INSERT INTO partner (number, name) VALUES ('10000001', 'Partner 123')`);
    await db.query(`INSERT INTO staff_position ("administratorId") VALUES ('1')`);
    await db.query(
        `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES (1, 1, '2000-01-01')`,
    );
    await db.query(`INSERT INTO counterparty ("isActive") VALUES (false)`);
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo") VALUES (1, 1, '2020-01-01', '2026-01-01')`,
    );
    await db.query(`INSERT INTO customer ("customFieldsCounterpartyid") VALUES ('1')`);
    puuid = (await db.query(`SELECT uuid FROM partner`))[0].uuid;
});

describe('partner without an open counterparty', () => {
    it('is deactivated once, journaled once, when nothing hangs on it', async () => {
        await db.query(`UPDATE customer SET "deletedAt" = now()`);
        expect((await evaluate()).decision).toBe('deactivated');
        expect((await evaluate()).decision).toBe('skipped');
        expect(await status()).toBe('inactive');
        expect(await logs('retire-empty')).toHaveLength(1);
        expect(await tasks()).toHaveLength(0);
    });

    it('decides without writing in a dry run', async () => {
        await db.query(`UPDATE customer SET "deletedAt" = now()`);
        expect((await evaluate(true, true)).decision).toBe('deactivated');
        expect(await status()).toBe('active');
        expect(await logs('retire-empty')).toHaveLength(0);
    });

    it.each([
        ['open order', () => hangOrder()],
        [
            'unpaid proforma invoice',
            () =>
                db.query(
                    `INSERT INTO proforma_invoice ("counterpartyId", status) VALUES (1, 'issued')`,
                ),
        ],
        [
            'agreement',
            () =>
                db.query(
                    `INSERT INTO rebate_agreement (number, "partnerUuid", status) VALUES ('A-1', '${puuid}', 'active')`,
                ),
        ],
        [
            'effective commitment',
            () =>
                db.query(
                    `INSERT INTO partner_commitment (number, "partnerId", status, "validTo") VALUES ('C-1', 1, 'effective', current_date + 5)`,
                ),
        ],
        [
            'balance',
            () =>
                db.query(
                    `INSERT INTO settlement_balance ("counterpartyId", currency, "closingBalance") VALUES ('1', 'RUB', -1000)`,
                ),
        ],
        [
            'territory assignment',
            () =>
                db.query(
                    `INSERT INTO partner_territory_member ("partnerId", "territoryId", "channelId", kind, "validFrom") VALUES (1, 1, 1, 'primary', '2020-01-01')`,
                ),
        ],
    ])('keeps the partner and sends a task when an %s hangs on it', async (_name, hangOn) => {
        await db.query(`UPDATE customer SET "deletedAt" = now()`);
        await hangOn();
        expect((await evaluate()).decision).toBe('task');
        expect(await status()).toBe('active');
        expect(await tasks()).toHaveLength(1);
    });

    it('does not count a delivered order or a paid proforma invoice', async () => {
        await db.query(`UPDATE customer SET "deletedAt" = now()`);
        await db.query(
            `INSERT INTO "order" ("customerId", "customFieldsCounterpartyid", "orderPlacedAt", state) VALUES (1, '1', now(), 'Delivered')`,
        );
        await db.query(
            `INSERT INTO proforma_invoice ("counterpartyId", status) VALUES (1, 'paid')`,
        );
        expect((await evaluate()).decision).toBe('deactivated');
    });

    it('sends one task keyed by the partner uuid, without assignee and department, and sends it once', async () => {
        await hangOrder();
        await evaluate();
        await evaluate();
        await sender.processDue();
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(1);
        const body = createActionTask.mock.calls[0][0] as Record<string, unknown>;
        expect(body).toMatchObject({
            kind: 'partner.no-counterparties',
            businessKey: puuid,
            partnerNoCounterparties: {
                reason: 'all-counterparties-inactive',
                responsibleManager: { id: 'manager-1' },
            },
        });
        expect(body).not.toHaveProperty('assignee');
        expect(body).not.toHaveProperty('department');
        expect((await tasks())[0].revision).toBe(
            Number(new Date().toISOString().slice(0, 10).replace(/-/g, '')),
        );
    });

    it('updates the open task with a higher revision when the facts change and never moves it', async () => {
        await hangOrder();
        await evaluate();
        const first = Number((await tasks())[0].revision);
        await db.query(
            `INSERT INTO rebate_agreement (number, "partnerUuid", status) VALUES ('A-1', '${puuid}', 'active')`,
        );
        await evaluate();
        const rows = await tasks();
        expect(rows).toHaveLength(1);
        expect(Number(rows[0].revision)).toBeGreaterThan(first);
        expect(rows[0].businessKey).toBe(puuid);
    });

    it('starts a new episode with a new key after the person closed the task', async () => {
        await hangOrder();
        await evaluate();
        expect(await closer.tryHandle(ctx, closedEvent(puuid))).toBe('applied');
        expect(await status()).toBe('active');
        expect((await tasks())[0]).toMatchObject({ status: 'closed', resolution: 'closed' });
        await evaluate();
        const rows = await tasks();
        expect(rows).toHaveLength(2);
        expect(rows[1].businessKey).toMatch(new RegExp(`^${puuid}:\\d{8}$`));
    });

    it('re-runs the check on a person closing the task and deactivates only when nothing hangs', async () => {
        await hangOrder();
        await evaluate();
        await db.query(`UPDATE "order" SET state = 'Delivered'`);
        await db.query(`UPDATE customer SET "deletedAt" = now()`);
        await closer.tryHandle(ctx, closedEvent(puuid));
        expect(await status()).toBe('inactive');
        expect(await tasks()).toHaveLength(1);
    });

    it('ends an open task when a link appears again', async () => {
        await hangOrder();
        await evaluate();
        await sender.processDue();
        await db.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, 1, '2026-12-01')`,
        );
        expect((await evaluate()).decision).toBe('has-link');
        expect(await tasks()).toMatchObject([{ pendingCloses: true, sendStatus: 'queued' }]);
        await sender.processDue();
        expect(createActionTask).toHaveBeenCalledTimes(2);
        expect(createActionTask.mock.calls[1][0]).toMatchObject({
            closed: true,
            businessKey: puuid,
        });
    });

    it('ignores a closed event of another kind or an unknown key', async () => {
        const other = JSON.stringify({
            eventType: 'action-task.closed',
            payload: { kind: 'partner.followup', businessKey: 'x', outcome: 'completed' },
        });
        expect(await closer.tryHandle(ctx, other)).toBeNull();
        expect(await closer.tryHandle(ctx, closedEvent('unknown'))).toBe('foreign');
    });

    it('two sweeps at once on the same partner deactivate it once', async () => {
        await db.query(`UPDATE customer SET "deletedAt" = now()`);
        await Promise.all([evaluate(), evaluate()]);
        expect(await logs('retire-empty')).toHaveLength(1);
    });

    it('two sweeps at once on a partner with an order leave one task and send it once', async () => {
        await hangOrder();
        await Promise.all([evaluate(), evaluate()]);
        await sender.processDue();
        expect(await tasks()).toHaveLength(1);
        expect(createActionTask).toHaveBeenCalledTimes(1);
    });

    it('does not swallow a failing check and leaves the partner as it was', async () => {
        const spy = vi.spyOn(hang, 'facts').mockRejectedValueOnce(new Error('read failed'));
        await expect(evaluate()).rejects.toThrow('read failed');
        spy.mockRestore();
        expect(await status()).toBe('active');
    });
});
