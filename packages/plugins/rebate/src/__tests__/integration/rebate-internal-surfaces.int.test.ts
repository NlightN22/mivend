import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

// Real Postgres: an internal agreement, and every program document, stays out of each client query.
const { schema, extra } = testSchemaOptions('rebate_internal');
const PARTNER = '11111111-1111-4111-8111-111111111111';
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROGRAM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PARTICIPATION = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

let db: DataSource;
let client: RebateClientReadService;
const ctx = { activeUserId: 100 } as never;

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
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, status varchar,
        currency varchar, "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb,
        "limitAmount" bigint, "goalAmount" bigint, "goalSnapshotAmount" bigint, "publishedToClient" boolean default false)`);
    await db.query(
        `CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, id serial primary key, uuid uuid, status varchar, "publishedToClient" boolean)`,
    );
    await db.query(
        `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "programUuid" uuid, "partnerUuid" uuid, "publishedToClient" boolean)`,
    );
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid, number varchar, "agreementUuid" uuid,
        "programUuid" uuid, "periodFrom" date, "periodTo" date, amount bigint, "erpTransferStatus" varchar,
        "adjustmentAmount" bigint default 0, status varchar default 'confirmed', kind varchar not null default 'regular')`);
    await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [PARTNER]);
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, 10, '2020-01-01')`,
    );
    await db.query(
        `INSERT INTO customer ("userId", "customFieldsCounterpartyid") VALUES (100, '10')`,
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", status, currency, "periodFrom", "periodTo", scale)
         VALUES ($1, '1', $2, 'active', 'RUB', current_date - 10, current_date + 10, '[{"threshold":1,"ratePercent":2}]')`,
        [AGREEMENT, PARTNER],
    );
    await db.query(
        `INSERT INTO rebate_program (uuid, status, "publishedToClient") VALUES ($1, 'active', false)`,
        [PROGRAM],
    );
    await db.query(
        `INSERT INTO rebate_program_participation (uuid, "programUuid", "partnerUuid", "publishedToClient") VALUES ($1, $2, $3, false)`,
        [PARTICIPATION, PROGRAM, PARTNER],
    );
    await db.query(
        `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "programUuid", "periodFrom", "periodTo", amount, "erpTransferStatus")
         VALUES (gen_random_uuid(), '2', $1, NULL, current_date - 10, current_date, 100, 'posted'),
                (gen_random_uuid(), '3', $2, $3, current_date - 10, current_date, 100, 'posted')`,
        [AGREEMENT, PARTICIPATION, PROGRAM],
    );
    const facts = {
        turnover: async () => ({ amount: 500, dataDate: new Date() }),
    } as unknown as RebateFactPort;
    client = new RebateClientReadService(createTestConnection(db), facts);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

const surfaces = async (uuid: string): Promise<unknown[]> => [
    await client.progress(ctx, uuid),
    await client.settlements(ctx, uuid),
];

describe('internal rebates in the client portal', () => {
    it('keeps an unpublished agreement out of the list, the progress and the settlements', async () => {
        expect(await client.agreements(ctx)).toEqual([]);
        expect(await surfaces(AGREEMENT)).toEqual([null, []]);
    });

    it('shows it only while it is published', async () => {
        await db.query(`UPDATE rebate_agreement SET "publishedToClient" = true`);
        expect((await client.agreements(ctx)).map(a => a.uuid)).toEqual([AGREEMENT]);
        expect((await client.settlements(ctx, AGREEMENT)).map(s => s.number)).toEqual(['2']);
        await db.query(`UPDATE rebate_agreement SET "publishedToClient" = false`);
        expect(await client.agreements(ctx)).toEqual([]);
        expect(await surfaces(AGREEMENT)).toEqual([null, []]);
    });

    it.each([false, true])(
        'gives nothing of a program or a participation (published: %s)',
        async published => {
            await db.query(`UPDATE rebate_program SET "publishedToClient" = $1`, [published]);
            await db.query(`UPDATE rebate_program_participation SET "publishedToClient" = $1`, [
                published,
            ]);
            expect(await client.agreements(ctx)).toEqual([]);
            expect(await surfaces(PARTICIPATION)).toEqual([null, []]);
            expect(await surfaces(PROGRAM)).toEqual([null, []]);
        },
    );
});
