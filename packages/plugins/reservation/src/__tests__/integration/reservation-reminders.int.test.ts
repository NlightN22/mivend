import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { readDueReserves } from '../../reminders/due-reminders.query';
import { OrderManagerService } from '../../reminders/order-manager.service';
import { ReservationDigestService } from '../../reminders/reservation-digest.service';
import { ReservationReminderLedger } from '../../reminders/reservation-reminder.ledger';
import { ReservationReminderService } from '../../reminders/reservation-reminder.service';
import { ReservationSettings } from '../../reservation-settings';

// Real Postgres: who is told what, once per end date, also under a double run.
const { schema, extra } = testSchemaOptions('reservation_reminders');
const ctx = {} as never;
let db: DataSource;
let sent: Array<Record<string, string>>;
let reminders: ReservationReminderService;
let digests: ReservationDigestService;
let managers: OrderManagerService;

const TABLES = [
    `"order" (id serial primary key, code varchar, state varchar default 'PaymentSettled',
        "customFieldsCounterpartyid" varchar, "customFieldsLatestfulfillmentstate" varchar, "customFieldsErpstatus" varchar)`,
    `counterparty (id serial primary key, "assignedManagerId" varchar, "managerErpId" varchar)`,
    `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
    `employee_manager ("erpId" varchar, "managerErpIds" varchar[], "isActive" boolean default true, "isDeleted" boolean default false)`,
    `reservation (id serial primary key, "orderId" varchar, status varchar default 'active', "expiresAt" timestamp)`,
    `reservation_term_request ("orderId" varchar, kind varchar, status varchar)`,
    `order_status_reference (code varchar, shipped boolean, "isDeleted" boolean default false)`,
    `reservation_reminder (id serial primary key, uuid uuid, "reservationId" varchar, "orderCode" varchar, kind varchar,
        "endsAt" timestamp, "recipientAdministratorId" varchar, "digestDay" date,
        UNIQUE ("reservationId", kind, "endsAt", "recipientAdministratorId"))`,
];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    for (const table of TABLES) await db.query(`CREATE TABLE ${table}`);
    const connection = createTestConnection(db);
    const sender = {
        send: async (_c: unknown, input: Record<string, string>) => {
            sent.push(input);
        },
    };
    reminders = new ReservationReminderService(
        connection,
        new ReportingHierarchyService(connection),
        new ReservationReminderLedger(connection),
        new ReservationSettings({}),
    );
    digests = new ReservationDigestService(connection, sender as never);
    managers = new OrderManagerService(connection);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    sent = [];
    await db.query(
        `TRUNCATE "order", counterparty, administrator, employee_manager, reservation,
            reservation_term_request, order_status_reference, reservation_reminder RESTART IDENTITY`,
    );
    // Administrator 1 is the manager; the direct head has no administrator, the one above is administrator 2.
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('m'), ('top')`);
    await db.query(
        `INSERT INTO employee_manager ("erpId", "managerErpIds") VALUES ('m', '{vacant}'), ('vacant', '{top}')`,
    );
    await db.query(
        `INSERT INTO counterparty ("assignedManagerId", "managerErpId") VALUES ('1', 'm')`,
    );
    await db.query(`INSERT INTO order_status_reference (code, shipped) VALUES ('DONE', true)`);
});

async function reserve(
    code: string,
    inDays: number,
    order: { state?: string; erpStatus?: string; counterpartyId?: string } = {},
): Promise<string> {
    const [{ id }] = await db.query(
        `INSERT INTO "order" (code, state, "customFieldsCounterpartyid", "customFieldsErpstatus")
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [
            code,
            order.state ?? 'PaymentSettled',
            order.counterpartyId ?? '1',
            order.erpStatus ?? null,
        ],
    );
    await db.query(`INSERT INTO reservation ("orderId", "expiresAt") VALUES ($1, $2)`, [
        String(id),
        new Date(Date.now() + inDays * 86_400_000),
    ]);
    return String(id);
}

const run = async (): Promise<void> => {
    await reminders.recordDue(ctx);
    await digests.deliver(ctx);
};

const to = (recipient: string): Array<Record<string, string>> =>
    sent.filter(n => n.recipientId === recipient);

describe('reservation reminders', () => {
    it('names, in one read, only the orders whose counterparty has a live manager', async () => {
        await db.query(
            `INSERT INTO administrator ("customFieldsErpid", "deletedAt") VALUES ('gone', now())`,
        );
        await db.query(`INSERT INTO counterparty ("assignedManagerId") VALUES (NULL), ('3')`);
        const managed = await reserve('1001', -1);
        const unassigned = await reserve('1002', -1, { counterpartyId: '2' });
        const deleted = await reserve('1003', -1, { counterpartyId: '3' });
        const orphan = await reserve('1004', -1, { counterpartyId: '99' });

        await expect(
            managers.ordersWithManager(ctx, [managed, unassigned, deleted, orphan]),
        ).resolves.toEqual(new Set([managed]));
    });

    it('sends the manager one digest of reserves ending within 3 days, and nothing twice', async () => {
        await reserve('1001', 2);
        await reserve('1002', 1);
        await reserve('far', 4);

        await run();
        await run();

        expect(sent).toHaveLength(1);
        expect(to('1')[0]).toMatchObject({
            recipientType: 'administrator',
            sourceType: 'reservation-ending-digest',
        });
        expect(to('1')[0]!.message).toMatch(/^1002 \S+\n1001 \S+$/);
    });

    it('rewrites the day digest with a reserve found later, and announces a new end date again', async () => {
        const first = await reserve('1001', 1);
        await run();
        await reserve('1002', 2);
        await run();
        await db.query(
            `UPDATE reservation SET "expiresAt" = "expiresAt" + interval '1 day' WHERE "orderId" = $1`,
            [first],
        );
        await run();

        expect(sent).toHaveLength(3);
        expect(new Set(sent.map(n => n.sourceId)).size).toBe(1);
        expect(sent[1]!.message.split('\n')).toHaveLength(2);
        expect(sent[2]!.message.match(/^1001 /gm)).toHaveLength(2);
    });

    it('records and sends once when two sweeps run at once', async () => {
        await reserve('1001', 1);
        await reserve('1002', -1);

        await Promise.all([run(), run()]);

        expect(to('1')).toHaveLength(1);
        expect(to('2')).toHaveLength(1);
    });

    it('tells the head only after the end, passing over a head without a login', async () => {
        await reserve('ending', 1);
        await reserve('ended', -1);

        await run();

        expect(to('2')).toHaveLength(1);
        expect(to('2')[0]).toMatchObject({ sourceType: 'reservation-overdue-digest' });
        expect(to('2')[0]!.message).toContain('ended');
        expect(to('2')[0]!.message).not.toContain('ending');
        expect(to('1')[0]!.message).not.toContain('ended');
    });

    it('skips shipped orders, open extension requests and released reserves', async () => {
        for (const days of [1, -1]) {
            await reserve('shipped', days, { state: 'Shipped' });
            await reserve('erp-shipped', days, { erpStatus: 'DONE' });
            const waiting = await reserve('waiting', days);
            await db.query(
                `INSERT INTO reservation_term_request VALUES ($1, 'extend', 'submitted')`,
                [waiting],
            );
        }
        const released = await reserve('released', 1);
        await db.query(`UPDATE reservation SET status = 'released' WHERE "orderId" = $1`, [
            released,
        ]);

        await run();

        expect(sent).toEqual([]);
    });

    it('reminds a manager assigned after the first look, and finds the order manager', async () => {
        await db.query(`INSERT INTO counterparty ("assignedManagerId") VALUES (NULL)`);
        const orphan = await reserve('orphan', 1, { counterpartyId: '2' });
        await run();
        expect(sent).toEqual([]);
        expect(await managers.managerOf(ctx, orphan)).toBeNull();

        await db.query(`UPDATE counterparty SET "assignedManagerId" = '1' WHERE id = 2`);
        await run();

        expect(to('1')).toHaveLength(1);
        expect(await managers.managerOf(ctx, orphan)).toBe('1');
    });
});

function relationsScannedSequentially(node: Record<string, unknown>): string[] {
    const own = node['Node Type'] === 'Seq Scan' ? [String(node['Relation Name'])] : [];
    const children = (node.Plans as Array<Record<string, unknown>> | undefined) ?? [];
    return [...own, ...children.flatMap(relationsScannedSequentially)];
}

describe('order lookups by a text order id use the order primary key', () => {
    it('finds the manager of one order', async () => {
        const id = await reserve('1001', -1);
        await expect(managers.managerOf(ctx, id)).resolves.toBe('1');
    });

    it('plans the due-reserve read without scanning the order table', async () => {
        await db.query(`INSERT INTO "order" (code, "customFieldsCounterpartyid")
            SELECT 'bulk-' || i, '1' FROM generate_series(1, 5000) i`);
        await reserve('1001', -1);
        await db.query('ANALYZE "order"; ANALYZE reservation');
        const explain = {
            getRepository: () => ({
                query: (sql: string, params: unknown[]) =>
                    db.query(`EXPLAIN (FORMAT JSON) ${sql}`, params),
            }),
        };
        const window = {
            kind: 'overdue' as const,
            endsAfter: null,
            endsUntil: new Date(),
            afterId: 0,
            limit: 10,
        };
        const rows = (await readDueReserves(explain as never, ctx, window)) as unknown as Array<{
            'QUERY PLAN': Array<{ Plan: Record<string, unknown> }>;
        }>;
        expect(relationsScannedSequentially(rows[0]['QUERY PLAN'][0].Plan)).not.toContain('order');
    });
});
