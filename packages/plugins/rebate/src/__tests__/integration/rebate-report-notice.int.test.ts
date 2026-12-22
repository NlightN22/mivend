import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

import { RebateAccrualReportNotice } from '../../entities/rebate-accrual-report-notice.entity';
import { RebateAgreement } from '../../entities/rebate-agreement.entity';
import {
    previousMonth,
    RebateAccrualReportNoticeService,
} from '../../rebate-accrual-report-notice.service';

// Real Postgres: one notice per agreement and month, only for a published agreement with booked accrual.
const { schema, extra } = testSchemaOptions('rebate_report_notice');
const ENTITIES = [RebateAgreement, RebateAccrualReportNotice];
const P1 = '11111111-1111-4111-8111-111111111111';
const A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const A2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TODAY = '2027-02-03';

let db: DataSource;
let service: RebateAccrualReportNoticeService;
let enabled = true;
let sent: Array<{ recipientId: string; message: string; sourceId: string }> = [];

const slice = (agreement: string, from: string, to: string, amount: number): Promise<unknown> =>
    db.query(
        `INSERT INTO rebate_accrual_slice (uuid, "agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", "factBase", "ratePercent", "amountAccrued", "factDataDate")
         VALUES (gen_random_uuid(), $1, 1, $2, $3, 1000000, 2, $4, '2027-02-01')`,
        [agreement, from, to, amount],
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
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(
        `CREATE TABLE customer (id serial primary key, "userId" int, "customFieldsCounterpartyid" varchar, "customFieldsPortalrole" varchar, "deletedAt" timestamp)`,
    );
    await db.query(`CREATE TABLE "user" (id serial primary key, "deletedAt" timestamp)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
        "sliceFrom" date, "sliceTo" date, kind varchar default 'accrual', "factBase" bigint,
        "ratePercent" numeric(9,4), "amountAccrued" bigint, "factDataDate" timestamp)`);
    service = new RebateAccrualReportNoticeService(
        createTestConnection(db),
        {
            send: async (
                _c: unknown,
                input: { recipientId: string; message: string; sourceId: string },
            ) => {
                sent.push(input);
                return input;
            },
        } as never,
        { isEnabled: async () => enabled } as never,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    enabled = true;
    sent = [];
    await db.query(
        `TRUNCATE partner, partner_counterparty, customer, "user", rebate_agreement, rebate_accrual_slice, rebate_accrual_report_notice RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [P1]);
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, 10, '2020-01-01')`,
    );
    await db.query(`INSERT INTO "user" ("deletedAt") VALUES (NULL), (NULL), (NULL)`);
    await db.query(
        `INSERT INTO customer ("userId", "customFieldsCounterpartyid", "customFieldsPortalrole") VALUES (1, '10', NULL), (2, '10', 'acting_profile'), (3, '99', NULL)`,
    );
    const row = `(uuid, number, version, "partnerUuid", status, currency, "periodFrom", "periodTo", "settlementInterval", metric, scale, "publishedToClient", "templateUuid", "templateVersion", "scaleMethod", "belowFloorAllowed")`;
    await db.query(
        `INSERT INTO rebate_agreement ${row} VALUES
         ($1, '1000000001', 1, $3, 'active', 'RUB', '2027-01-01', '2027-12-31', 'month', 'turnover', '[]', true, gen_random_uuid(), 1, 'whole-turnover', false),
         ($2, '1000000002', 1, $3, 'active', 'RUB', '2027-01-01', '2027-12-31', 'month', 'turnover', '[]', false, gen_random_uuid(), 1, 'whole-turnover', false)`,
        [A1, A2, P1],
    );
    await slice(A1, '2027-01-01', '2027-01-15', 3000);
    await slice(A1, '2027-01-16', '2027-01-31', 4500);
    await slice(A2, '2027-01-01', '2027-01-31', 100);
});

describe('previousMonth', () => {
    it('is the last ended calendar month, across a year end', () => {
        expect(previousMonth('2027-02-03')).toBe('2027-01');
        expect(previousMonth('2027-01-01')).toBe('2026-12');
    });
});

describe('RebateAccrualReportNoticeService on real Postgres', () => {
    it('tells the partner portal logins the month once, never an acting profile, and nothing twice', async () => {
        const first = await service.run({ ...testRequestContext } as never, TODAY);
        expect(first).toEqual({ month: '2027-01', sent: 1, skipped: 0 });
        expect(sent).toEqual([
            {
                recipientType: 'customer',
                recipientId: '1',
                kind: 'info',
                sourceType: 'rebate-accrual-report',
                sourceId: '1000000001:2027-01',
                title: 'Rebate accrual report',
                message: '1000000001|2027-01|75.00|75.00|RUB',
            },
        ]);
        await service.run({ ...testRequestContext } as never, TODAY);
        expect(sent).toHaveLength(1);
    });

    it('sends nothing and remembers nothing while the type is off, then sends once it is on', async () => {
        enabled = false;
        await service.run({ ...testRequestContext } as never, TODAY);
        expect(sent).toHaveLength(0);
        enabled = true;
        await service.run({ ...testRequestContext } as never, TODAY);
        expect(sent).toHaveLength(1);
    });

    it('waits until accrual is booked through the last day of the month', async () => {
        await db.query(`DELETE FROM rebate_accrual_slice WHERE "sliceFrom" = '2027-01-16'`);
        await slice(A1, '2027-01-16', '2027-01-25', 1000);
        await service.run({ ...testRequestContext } as never, TODAY);
        expect(sent).toHaveLength(0);
        // A slice that crosses into February proves January is booked; it belongs to February.
        await slice(A1, '2027-01-26', '2027-02-02', 500);
        await service.run({ ...testRequestContext } as never, TODAY);
        expect(sent.map(s => s.message)).toEqual(['1000000001|2027-01|40.00|40.00|RUB']);
    });

    it('keeps notifying the others when one agreement fails, and reports the failure', async () => {
        await db.query(`UPDATE rebate_agreement SET "publishedToClient" = true WHERE uuid = $1`, [
            A2,
        ]);
        await slice(A2, '2027-01-02', '2027-02-02', 100);
        const send = (service as unknown as { sender: { send: unknown } }).sender;
        const original = send.send as (c: unknown, i: { sourceId: string }) => Promise<unknown>;
        send.send = async (c: unknown, input: { sourceId: string }) => {
            if (input.sourceId.startsWith('1000000001')) throw new Error('boom');
            return original(c, input);
        };
        await expect(service.run({ ...testRequestContext } as never, TODAY)).rejects.toThrow(
            /1 rebate report/,
        );
        expect(sent.map(s => s.sourceId)).toEqual(['1000000002:2027-01']);
        send.send = original;
    });

    it('reports the last month of an agreement that ends inside it', async () => {
        await db.query(`UPDATE rebate_agreement SET "periodTo" = '2027-01-31' WHERE uuid = $1`, [
            A1,
        ]);
        await db.query(`UPDATE rebate_agreement SET "periodTo" = '2027-01-28' WHERE uuid = $1`, [
            A1,
        ]);
        await db.query(`DELETE FROM rebate_accrual_slice WHERE "sliceFrom" = '2027-01-16'`);
        await slice(A1, '2027-01-16', '2027-01-28', 4500);
        await service.run({ ...testRequestContext } as never, TODAY);
        expect(sent).toHaveLength(1);
    });

    it('does not report a month without a booked accrual', async () => {
        await db.query(`TRUNCATE rebate_accrual_slice`);
        const result = await service.run({ ...testRequestContext } as never, TODAY);
        expect(result.sent).toBe(0);
        expect(sent).toHaveLength(0);
    });

    it('sends once under parallel runs', async () => {
        await Promise.all([
            service.run({ ...testRequestContext } as never, TODAY),
            service.run({ ...testRequestContext } as never, TODAY),
        ]);
        expect(sent).toHaveLength(1);
    });
});
