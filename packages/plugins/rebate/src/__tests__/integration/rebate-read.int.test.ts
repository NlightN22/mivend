import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateFactPort } from '../../rebate-fact-source';
import { RebateReadService } from '../../rebate-read.service';

// Real Postgres: the agreement read carries the partner id and name for the agreement page.
const { schema, extra } = testSchemaOptions('rebate_read');
const ctx = {} as never;
const A1 = '10000000-0000-4000-8000-000000000001';
const A2 = '10000000-0000-4000-8000-000000000002';
const P1 = '20000000-0000-4000-8000-000000000001';
const P_UNKNOWN = '20000000-0000-4000-8000-000000000009';
const T1 = '30000000-0000-4000-8000-000000000001';

let db: DataSource;
let service: RebateReadService;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`);
    await db.query(
        `CREATE TABLE partner_commitment (id serial primary key, uuid uuid, number varchar)`,
    );
    await db.query(
        `CREATE TABLE rebate_recipient_change (uuid uuid, "agreementUuid" uuid, status varchar)`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar, version int, "partnerUuid" uuid,
        "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar, "periodFrom" date, "periodTo" date,
        "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint, "goalPartnerCommitmentUuid" uuid, "goalSnapshotAmount" bigint,
        "goalAmount" bigint, "publishedToClient" boolean default false)`);
    await db.query(`INSERT INTO partner (uuid, name) VALUES ($1, 'Alpha Trade')`, [P1]);
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, version, "partnerUuid", "templateUuid", "templateVersion", currency, status,
            "periodFrom", "periodTo", "settlementInterval", metric, scale)
         VALUES ($1, '1001', 1, $3, $4, 1, 'RUB', 'draft', '2027-01-01', '2027-12-31', 'quarter', 'turnover', '[]'),
                ($2, '1002', 1, $5, $4, 1, 'RUB', 'draft', '2027-01-01', '2027-12-31', 'quarter', 'turnover', '[]')`,
        [A1, A2, P1, T1, P_UNKNOWN],
    );
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint,  assortment jsonb,id serial primary key, "agreementUuid" uuid, "agreementVersion" int,
        kind varchar, "sliceTo" date, "factBase" bigint, "factDataDate" timestamp)`);
    await db.query(
        `INSERT INTO rebate_accrual_slice ("agreementUuid", "agreementVersion", kind, "sliceTo", "factBase", "factDataDate")
         VALUES ($1, 1, 'accrual', '2027-03-31', 600, now()), ($1, 1, 'reversal', '2027-06-30', 300, now())`,
        [A1],
    );
    service = new RebateReadService(createTestConnection(db), new RebateFactPort());
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

describe('RebateReadService agreement on real Postgres', () => {
    it('adds the partner id and name', async () => {
        expect(await service.agreement(ctx, A1)).toMatchObject({
            number: '1001',
            partnerName: 'Alpha Trade',
        });
    });

    it('keeps an agreement whose partner row is unknown, with an empty name', async () => {
        expect(await service.agreement(ctx, A2)).toMatchObject({
            number: '1002',
            partnerId: null,
            partnerName: null,
        });
        expect((await service.agreementsOfPartner(ctx, P1)).map(a => a.number)).toEqual(['1001']);
    });
});

describe('RebateReadService progress on real Postgres', () => {
    it('takes the latest slice of the current version, a reversal too', async () => {
        expect(await service.progress(ctx, A1)).toMatchObject({ factBase: 300 });
        expect(await service.progress(ctx, A2)).toBeNull();
    });
});
