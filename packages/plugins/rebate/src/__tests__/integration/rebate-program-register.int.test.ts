import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateRegisterService } from '../../rebate-register.service';

// Real Postgres: program settlements in the registry and on the card, next to an agreement settlement.
const { schema, extra } = testSchemaOptions('rebate_program_register');
const ctx = {} as never;
const AGREEMENT = '10000000-0000-4000-8000-000000000001';
const PROGRAM = '50000000-0000-4000-8000-000000000001';
const PARTICIPATION = '60000000-0000-4000-8000-000000000001';
const P1 = '20000000-0000-4000-8000-000000000001';
const P2 = '20000000-0000-4000-8000-000000000002';
const SETTLEMENT = '70000000-0000-4000-8000-000000000002';

let db: DataSource;
let service: RebateRegisterService;

type Filter = NonNullable<Parameters<RebateRegisterService['settlements']>[1]>['filter'];

const found = async (filter: Filter): Promise<unknown[]> =>
    (await service.settlements(ctx, { filter })).items.map(i => i.number);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`);
    await db.query(
        `CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, currency varchar)`,
    );
    await db.query(
        `CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, id serial primary key, uuid uuid, number varchar, currency varchar)`,
    );
    await db.query(
        `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "partnerUuid" uuid)`,
    );
    await db.query(
        `CREATE TABLE rebate_settlement_adjustment (id serial primary key, uuid uuid, "settlementUuid" uuid, amount bigint, reason varchar, "createdAt" timestamp default now())`,
    );
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid, number varchar, "agreementUuid" uuid,
        "programUuid" uuid, "agreementVersion" int, "periodFrom" date, "periodTo" date, amount bigint, "adjustmentAmount" bigint default 0, status varchar default 'created', "revision" int default 0, "reviewNote" varchar, "reviewedAt" timestamp,
        "erpTransferStatus" varchar default 'not_sent', "factBase" bigint default 0, "ratePercent" numeric default 0,
        "settledBefore" bigint default 0, "erpId" varchar, "erpTransferNote" varchar, "correctsSettlementUuid" uuid,
        kind varchar not null default 'regular', "recalculationVersion" int not null default 0)`);
    await db.query(
        `CREATE TABLE rebate_settlement_line (id serial primary key, "settlementUuid" uuid, "documentId" varchar)`,
    );
    await db.query(
        `INSERT INTO partner (uuid, name) VALUES ($1, 'Alpha Trade'), ($2, 'Beta Supply')`,
        [P1, P2],
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", currency) VALUES ($1, '1001', $2, 'RUB')`,
        [AGREEMENT, P1],
    );
    await db.query(
        `INSERT INTO rebate_program (uuid, number, currency) VALUES ($1, '3001', 'USD')`,
        [PROGRAM],
    );
    await db.query(
        `INSERT INTO rebate_program_participation (uuid, "partnerUuid") VALUES ($1, $2)`,
        [PARTICIPATION, P2],
    );
    await db.query(
        `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "programUuid", "agreementVersion", "periodFrom", "periodTo", amount)
         VALUES (gen_random_uuid(), '2001', $1, NULL, 1, '2027-01-01', '2027-03-31', 100),
                ($4, '2002', $2, $3, 4, '2027-04-01', '2027-06-30', 500)`,
        [AGREEMENT, PARTICIPATION, PROGRAM, SETTLEMENT],
    );
    service = new RebateRegisterService(createTestConnection(db));
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

describe('RebateRegisterService program settlements on real Postgres', () => {
    it('lists them with the program as the source and the partner of the participation', async () => {
        const page = await service.settlements(ctx, { sort: { periodTo: 'ASC' } });
        expect(page.totalItems).toBe(2);
        expect(page.items).toMatchObject([
            { sourceKind: 'agreement', sourceUuid: AGREEMENT, partnerName: 'Alpha Trade' },
            {
                number: '2002',
                sourceKind: 'program',
                sourceUuid: PROGRAM,
                sourceNumber: '3001',
                partnerUuid: P2,
                partnerName: 'Beta Supply',
                currency: 'USD',
            },
        ]);
    });

    it('filters them by the source number and the partner', async () => {
        expect(await found({ sourceNumber: { eq: '3001' } })).toEqual(['2002']);
        expect(await found({ partnerName: { contains: 'beta' } })).toEqual(['2002']);
        expect(await found({ sourceNumber: { eq: '1001' } })).toEqual(['2001']);
    });

    it('reads the card of a program settlement', async () => {
        expect(await service.settlement(ctx, SETTLEMENT)).toMatchObject({
            sourceKind: 'program',
            sourceUuid: PROGRAM,
            sourceNumber: '3001',
            sourceVersion: 4,
            partnerName: 'Beta Supply',
            currency: 'USD',
        });
    });
});
