import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import type { RebateFactPort } from '../../rebate-fact-source';
import { RebateClientReadService } from '../../rebate-client-read.service';

// Real Postgres: a customer sees only published terms and progress of its own partner.
const { schema, extra } = testSchemaOptions('rebate_client_read');
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const A_OWN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const A_DRAFT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const A_OTHER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
// The pace forecast reads today's date: pin it so the fixed data date and the amounts hold on every day.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
const DAY_MS = 86_400_000;
const day = (offset: number): string =>
    new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
const FROM = day(-100);
const TO = day(100);
const SCALE = JSON.stringify([
    { threshold: 100_000, ratePercent: 2 },
    { threshold: 500_000, ratePercent: 4 },
]);

let db: DataSource;
let service: RebateClientReadService;
let userId: number | null;
let turnover: { amount: number; dataDate: Date } | null;
const ctx = () => ({ activeUserId: userId }) as never;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(
        `CREATE TABLE customer (id serial primary key, "userId" int, "customFieldsCounterpartyid" varchar, "deletedAt" timestamp)`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar, version int default 1, "partnerUuid" uuid,
        status varchar, currency varchar, "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb,
        "limitAmount" bigint, "goalAmount" bigint, "goalSnapshotAmount" bigint, "publishedToClient" boolean default false)`);
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid, number varchar, "agreementUuid" uuid, "periodFrom" date,
        "periodTo" date, amount bigint, "adjustmentAmount" bigint default 0, status varchar default 'created', "erpTransferStatus" varchar, kind varchar not null default 'regular')`);
    const facts = { turnover: async () => turnover } as unknown as RebateFactPort;
    service = new RebateClientReadService(createTestConnection(db), facts);
});

afterAll(async () => {
    vi.useRealTimers();
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE partner, partner_counterparty, customer, rebate_agreement, rebate_settlement RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid) VALUES ($1), ($2)`, [P1, P2]);
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo") VALUES (1, 10, '2020-01-01', NULL), (2, 20, '2020-01-01', NULL), (2, 21, '2020-01-01', '2020-06-01'), (2, 22, current_date + 30, NULL)`,
    );
    await db.query(
        `INSERT INTO customer ("userId", "customFieldsCounterpartyid") VALUES (100, '10'), (200, '20'), (300, '99'), (400, '22'), (500, '21')`,
    );
    const row = `(uuid, number, "partnerUuid", status, currency, "periodFrom", "periodTo", "settlementInterval", metric, scale, "limitAmount", "goalAmount", "publishedToClient")`;
    await db.query(
        `INSERT INTO rebate_agreement ${row} VALUES
         ($1, '1000000001', $4, 'active', 'RUB', $7::date, $8::date, 'quarter', 'turnover', $5, NULL, 1000000, true),
         ($2, '1000000002', $4, 'active', 'RUB', $7::date, $8::date, 'quarter', 'turnover', $5, NULL, NULL, false),
         ($3, '1000000003', $6, 'active', 'RUB', $7::date, $8::date, 'quarter', 'turnover', $5, NULL, NULL, true)`,
        [A_OWN, A_DRAFT, A_OTHER, P1, SCALE, P2, FROM, TO],
    );
    await db.query(
        `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "periodFrom", "periodTo", amount, "erpTransferStatus")
         VALUES (gen_random_uuid(), '2000000001', $1, '2027-01-01', '2027-03-31', 20000, 'posted'), (gen_random_uuid(), '2000000002', $2, '2027-01-01', '2027-03-31', 5, 'not_sent')`,
        [A_OWN, A_OTHER],
    );
    userId = 100;
    turnover = { amount: 600_000, dataDate: new Date('2027-06-01T00:00:00Z') };
});

describe('RebateClientReadService on real Postgres', () => {
    it('lists only the published agreements of the own partner', async () => {
        const rows = await service.agreements(ctx());
        expect(rows.map(r => r.uuid)).toEqual([A_OWN]);
        expect(Object.keys(rows[0])).not.toContain('partnerUuid');
        expect(Object.keys(rows[0])).not.toContain('approvalRequestId');
    });

    it('shows nothing to a customer without a partner, an unknown user and a signed-out call', async () => {
        userId = 300;
        expect(await service.agreements(ctx())).toEqual([]);
        userId = 999;
        expect(await service.agreements(ctx())).toEqual([]);
        userId = null;
        expect(await service.agreements(ctx())).toEqual([]);
    });

    it('shows nothing before a link starts and after it ended', async () => {
        userId = 400;
        expect(await service.agreements(ctx())).toEqual([]);
        userId = 500;
        expect(await service.agreements(ctx())).toEqual([]);
    });

    it('gives the turnover, the goal percent, the distance to the next step and both amounts', async () => {
        const progress = await service.progress(ctx(), A_OWN);
        expect(progress).toMatchObject({
            ratePercent: 4,
            currentStep: 1,
            nextStep: null,
            nextThreshold: null,
            missingToNext: null,
            factAmount: 600_000,
            goalPercent: 60,
            amountIfEndedNow: 24_000 - 20_000,
            amountAtGoal: 40_000,
        });
        turnover = { amount: 120_000, dataDate: new Date('2027-06-01T00:00:00Z') };
        expect(await service.progress(ctx(), A_OWN)).toMatchObject({
            currentStep: 0,
            nextStep: 1,
            nextThreshold: 500_000,
            nextRatePercent: 4,
            missingToNext: 380_000,
            goalPercent: 12,
            amountIfEndedNow: 0,
        });
    });

    it('gives progressive amounts for a progressive scale', async () => {
        await db.query(
            `UPDATE rebate_agreement SET "scaleMethod" = 'progressive' WHERE uuid = $1`,
            [A_OWN],
        );
        expect(await service.progress(ctx(), A_OWN)).toMatchObject({
            ratePercent: 4,
            amountIfEndedNow: 0,
            amountAtGoal: 28_000,
            forecastBonusAmount: 35_762 - 20_000,
        });
        expect((await service.agreements(ctx()))[0].scaleMethod).toBe('progressive');
    });

    it('forecasts the bonus at the current pace, never above the limit', async () => {
        expect(await service.progress(ctx(), A_OWN)).toMatchObject({
            forecastTurnover: 1_194_059,
            forecastBonusAmount: 47_762 - 20_000,
        });
        await db.query(`UPDATE rebate_agreement SET "limitAmount" = 21000 WHERE uuid = $1`, [
            A_OWN,
        ]);
        expect(await service.progress(ctx(), A_OWN)).toMatchObject({ forecastBonusAmount: 1_000 });
        turnover = { amount: 0, dataDate: new Date('2027-06-01T00:00:00Z') };
        expect(await service.progress(ctx(), A_OWN)).toMatchObject({
            forecastTurnover: null,
            forecastBonusAmount: null,
        });
    });

    it('caps the amount by the limit', async () => {
        await db.query(`UPDATE rebate_agreement SET "limitAmount" = 21000 WHERE uuid = $1`, [
            A_OWN,
        ]);
        expect(await service.progress(ctx(), A_OWN)).toMatchObject({
            amountIfEndedNow: 1_000,
            amountAtGoal: 21_000,
        });
    });

    it('shows the cap only when set, and the copied target of a linked commitment as the goal', async () => {
        const goalAndCap = async (): Promise<unknown> => {
            const rows = await service.agreements(ctx());
            const own = rows.find(r => r.uuid === A_OWN) as Record<string, unknown>;
            return { goalAmount: own.goalAmount, limitAmount: own.limitAmount };
        };
        await db.query(
            `UPDATE rebate_agreement SET "limitAmount" = NULL, "goalAmount" = NULL, "goalSnapshotAmount" = 700000 WHERE uuid = $1`,
            [A_OWN],
        );
        expect(await goalAndCap()).toEqual({ goalAmount: 700_000, limitAmount: null });
        await db.query(`UPDATE rebate_agreement SET "limitAmount" = 50000 WHERE uuid = $1`, [
            A_OWN,
        ]);
        expect(await goalAndCap()).toEqual({ goalAmount: 700_000, limitAmount: 50_000 });
    });

    it('refuses the progress and the settlements of an unpublished or foreign agreement', async () => {
        expect(await service.progress(ctx(), A_DRAFT)).toBeNull();
        expect(await service.progress(ctx(), A_OTHER)).toBeNull();
        expect(await service.settlements(ctx(), A_OTHER)).toEqual([]);
        userId = 200;
        expect((await service.settlements(ctx(), A_OTHER)).map(s => s.number)).toEqual([
            '2000000002',
        ]);
    });

    it('shows the settlements of the own agreement without the transfer internals', async () => {
        const rows = await service.settlements(ctx(), A_OWN);
        expect(rows).toEqual([
            expect.objectContaining({ number: '2000000001', amount: 20000, status: 'posted' }),
        ]);
        await db.query(
            `UPDATE rebate_settlement SET "erpTransferStatus" = 'rejected' WHERE number = '2000000001'`,
        );
        expect((await service.settlements(ctx(), A_OWN))[0].status).toBe('calculated');
    });

    it('treats an unknown fact as no progress, never zero', async () => {
        turnover = null;
        expect(await service.progress(ctx(), A_OWN)).toBeNull();
    });

    it('never gives the progress through a link that is not valid today', async () => {
        userId = 400;
        expect(await service.progress(ctx(), A_OTHER)).toBeNull();
        userId = 500;
        expect(await service.progress(ctx(), A_OTHER)).toBeNull();
    });
});
