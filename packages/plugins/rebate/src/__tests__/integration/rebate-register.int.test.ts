import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateRegisterService } from '../../rebate-register.service';

// Real Postgres: the registry lists every partner's agreements with the shared filter engine.
const { schema, extra } = testSchemaOptions('rebate_register');
const ctx = {} as never;
const A1 = '10000000-0000-4000-8000-000000000001';
const A2 = '10000000-0000-4000-8000-000000000002';
const A3 = '10000000-0000-4000-8000-000000000003';
const P1 = '20000000-0000-4000-8000-000000000001';
const P2 = '20000000-0000-4000-8000-000000000002';
const SCALE = JSON.stringify([
    { threshold: 100, ratePercent: 1 },
    { threshold: 500, ratePercent: 3 },
]);

let db: DataSource;
let service: RebateRegisterService;

const numbers = async (options: object): Promise<string[]> =>
    (await service.agreements(ctx, options)).items.map(i => String(i.number));

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`);
    await db.query(`CREATE TABLE rebate_agreement (id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid,
        currency varchar, status varchar, "periodFrom" date, "periodTo" date, "settlementInterval" varchar, scale jsonb, "goalAmount" bigint,
        version int default 1, "goalCommitmentUuid" uuid)`);
    await db.query(
        `CREATE TABLE rebate_program (id serial primary key, uuid uuid, number varchar, currency varchar)`,
    );
    await db.query(
        `CREATE TABLE rebate_program_participation (id serial primary key, uuid uuid, "partnerUuid" uuid)`,
    );
    await db.query(`CREATE TABLE rebate_accrual_slice (id serial primary key, "agreementUuid" uuid, kind varchar default 'accrual',
        "sliceTo" date, "factBase" bigint, "agreementVersion" int default 1, "amountAccrued" bigint default 0)`);
    await db.query(`CREATE TABLE contract (id serial primary key, currency varchar)`);
    await db.query(
        `CREATE TABLE contract_commitment (id serial primary key, uuid uuid, "contractId" int, kind varchar, target numeric(18,3))`,
    );
    await db.query(
        `CREATE TABLE contract_commitment_fact (id serial primary key, "commitmentId" int, state varchar, consumed numeric(18,3))`,
    );
    await db.query(
        `CREATE TABLE administrator (id serial primary key, "firstName" varchar, "lastName" varchar)`,
    );
    await db.query(
        `CREATE TABLE staff_position (id serial primary key, "administratorId" varchar)`,
    );
    await db.query(
        `CREATE TABLE partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE territory (id serial primary key, "headAdministratorId" varchar)`);
    await db.query(
        `CREATE TABLE territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE partner_territory_member (id serial primary key, "territoryId" int, "partnerId" int, "channelId" int,
        kind varchar, "validFrom" date, "validTo" date)`);
    await db.query(`CREATE TABLE rebate_settlement (id serial primary key, uuid uuid, number varchar, "agreementUuid" uuid,
        "periodFrom" date, "periodTo" date, amount bigint, status varchar default 'created', "erpTransferStatus" varchar default 'not_sent',
        "agreementVersion" int default 1, "programUuid" uuid, "factBase" bigint default 0, "ratePercent" numeric default 0, "settledBefore" bigint default 0,
        "erpId" varchar, "erpTransferNote" varchar, "correctsSettlementUuid" uuid)`);
    service = new RebateRegisterService(createTestConnection(db));
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE partner, rebate_agreement, rebate_accrual_slice, rebate_settlement, contract, contract_commitment,
         contract_commitment_fact, administrator, staff_position, partner_owner_assignment, territory, territory_assignee,
         partner_territory_member RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO partner (uuid, name) VALUES ($1, 'Alpha Trade'), ($2, 'Beta Supply')`,
        [P1, P2],
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", currency, status, "periodFrom", "periodTo", "settlementInterval", scale, "goalAmount")
         VALUES ($1, '1001', $4, 'RUB', 'active', '2027-01-01', '2027-12-31', 'quarter', $6, 1000),
                ($2, '1002', $5, 'RUB', 'draft', '2027-04-01', '2027-12-31', 'year', $6, NULL),
                ($3, '1003', $5, 'RUB', 'ended', '2026-01-01', '2026-12-31', 'year', $6, NULL)`,
        [A1, A2, A3, P1, P2, SCALE],
    );
    await db.query(
        `INSERT INTO rebate_accrual_slice ("agreementUuid", "sliceTo", "factBase", "amountAccrued")
         VALUES ($1, '2027-03-31', 200, 2), ($1, '2027-06-30', 600, 16)`,
        [A1],
    );
    await db.query(
        `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "periodFrom", "periodTo", amount)
         VALUES (gen_random_uuid(), '2001', $1, '2027-01-01', '2027-03-31', 2000), (gen_random_uuid(), '2002', $1, '2027-04-01', '2027-06-30', 18000)`,
        [A1],
    );
    await db.query(`INSERT INTO administrator ("firstName", "lastName") VALUES ('Ann', 'Lee')`);
    await db.query(`INSERT INTO staff_position ("administratorId") VALUES ('1')`);
    await db.query(
        `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES (1, 1, '2000-01-01')`,
    );
});

const linkCommitment = async (state: string, consumed: number | null): Promise<void> => {
    await db.query(`INSERT INTO contract (currency) VALUES ('RUB')`);
    await db.query(
        `INSERT INTO contract_commitment (uuid, "contractId", kind, target) VALUES ($1, 1, 'amount', 50)`,
        [A3],
    );
    await db.query(
        `INSERT INTO contract_commitment_fact ("commitmentId", state, consumed) VALUES (1, $1, $2)`,
        [state, consumed],
    );
    await db.query(`UPDATE rebate_agreement SET "goalCommitmentUuid" = $1 WHERE uuid = $2`, [
        A3,
        A2,
    ]);
};

const byNumber = async (number: string): Promise<Record<string, unknown>> =>
    (await service.agreements(ctx, { filter: { number: { eq: number } } })).items[0];

describe('RebateRegisterService agreements on real Postgres', () => {
    it('lists every partner with the current rate, step, goal and last settlement', async () => {
        const page = await service.agreements(ctx, { sort: { number: 'ASC' } });
        expect(page.totalItems).toBe(3);
        const [first] = page.items;
        expect(first).toMatchObject({
            number: '1001',
            partnerName: 'Alpha Trade',
            currentRatePercent: 3,
            currentStep: 1,
            goalPercent: 60,
            factBase: 600,
            expectedBonus: 18,
            goalKind: 'amount',
            goalValue: 1000,
            goalCurrency: 'RUB',
            responsibleId: '1',
            responsibleName: 'Ann Lee',
            lastSettlementNumber: '2002',
            lastSettlementAmount: 18000,
        });
    });

    it('keeps rate, step and goal unknown, not zero, before the first accrual', async () => {
        const page = await service.agreements(ctx, { filter: { number: { eq: '1002' } } });
        expect(page.items[0]).toMatchObject({
            currentRatePercent: null,
            currentStep: null,
            goalPercent: null,
            factBase: null,
            expectedBonus: null,
            goalValue: null,
            responsibleName: null,
            lastSettlementNumber: null,
        });
    });

    it('takes the fact of the latest slice, a reversal too, and only of the current version', async () => {
        await db.query(
            `INSERT INTO rebate_accrual_slice ("agreementUuid", "sliceTo", kind, "factBase", "amountAccrued")
             VALUES ($1, '2027-09-30', 'reversal', 300, -13)`,
            [A1],
        );
        expect(await byNumber('1001')).toMatchObject({ factBase: 300, expectedBonus: 5 });
        await db.query(`UPDATE rebate_agreement SET version = 2 WHERE uuid = $1`, [A1]);
        expect(await byNumber('1001')).toMatchObject({ factBase: null, expectedBonus: null });
    });

    it('reads the goal and fulfilment of a linked commitment', async () => {
        await linkCommitment('ON_TRACK', 20);
        expect(await byNumber('1002')).toMatchObject({
            goalKind: 'amount',
            goalValue: 5000,
            goalCurrency: 'RUB',
            goalPercent: 40,
        });
    });

    it('keeps the fulfilment unknown when the commitment source is stale', async () => {
        await linkCommitment('STALE', 20);
        expect(await byNumber('1002')).toMatchObject({ goalValue: 5000, goalPercent: null });
    });

    it('filters by the derived responsible, including not specified', async () => {
        expect(await numbers({ filter: { responsibleId: { in: ['1'] } } })).toEqual(['1001']);
        expect((await numbers({ filter: { responsibleId: { in: [null] } } })).sort()).toEqual([
            '1002',
            '1003',
        ]);
        expect(await numbers({ filter: { responsibleId: { notIn: ['1'] } } })).toHaveLength(2);
    });

    it('filters by status, partner id, partner name and period', async () => {
        expect(await numbers({ filter: { status: { in: ['draft', 'ended'] } } })).toHaveLength(2);
        const partnerId = (await db.query(`SELECT id FROM partner WHERE uuid = $1`, [P2]))[0].id;
        expect(
            (await numbers({ filter: { partnerId: { in: [String(partnerId)] } } })).sort(),
        ).toEqual(['1002', '1003']);
        expect(await numbers({ filter: { partnerName: { contains: 'alpha' } } })).toEqual(['1001']);
        expect(
            await numbers({
                filter: { periodFrom: { after: '2026-12-31T00:00:00Z' } },
                sort: { number: 'ASC' },
            }),
        ).toEqual(['1001', '1002']);
    });

    it('sorts, pages, and counts without loading the rows', async () => {
        expect(await numbers({ sort: { number: 'DESC' }, take: 2 })).toEqual(['1003', '1002']);
        expect(await numbers({ sort: { number: 'DESC' }, take: 2, skip: 2 })).toEqual(['1001']);
        const countOnly = await service.agreements(ctx, { take: 0 });
        expect(countOnly).toMatchObject({ items: [], totalItems: 3, totalItemsCapped: false });
    });

    it('refuses a field or an operator outside the whitelist', async () => {
        await expect(service.agreements(ctx, { filter: { scale: { eq: 'x' } } })).rejects.toThrow();
        await expect(service.agreements(ctx, { sort: { currency: 'ASC' } })).rejects.toThrow();
        await expect(
            service.agreements(ctx, { filter: { status: { contains: 'a' } } }),
        ).rejects.toThrow();
    });

    it('binds a hostile value as a parameter', async () => {
        const hostile = `'; DROP TABLE rebate_agreement; --`;
        expect(await numbers({ filter: { number: { eq: hostile } } })).toEqual([]);
        expect(await numbers({})).toHaveLength(3);
    });
});

describe('RebateRegisterService settlements on real Postgres', () => {
    it('lists settlements with their agreement and partner, filtered and sorted', async () => {
        const page = await service.settlements(ctx, {
            filter: { partnerName: { contains: 'alpha' }, amount: { gt: 5000 } },
            sort: { amount: 'DESC' },
        });
        expect(page.totalItems).toBe(1);
        expect(page.items[0]).toMatchObject({
            number: '2002',
            sourceKind: 'agreement',
            sourceUuid: A1,
            sourceNumber: '1001',
            partnerName: 'Alpha Trade',
            amount: 18000,
            factBase: 0,
            currency: 'RUB',
        });
        const all = await service.settlements(ctx, { sort: { periodTo: 'ASC' } });
        expect(all.items.map(i => i.number)).toEqual(['2001', '2002']);
    });
});

describe('RebateRegisterService settlement card on real Postgres', () => {
    it('reads one settlement with its agreement, partner and ERP transfer fields', async () => {
        const [row] = await db.query(`SELECT uuid FROM rebate_settlement WHERE number = '2002'`);
        await db.query(
            `UPDATE rebate_settlement SET "factBase" = 600, "ratePercent" = 3, "settledBefore" = 2000, "erpId" = 'erp-1',
                    "erpTransferNote" = 'DOC-1', "erpTransferStatus" = 'posted' WHERE uuid = $1`,
            [row.uuid],
        );
        expect(await service.settlement(ctx, row.uuid)).toMatchObject({
            number: '2002',
            sourceKind: 'agreement',
            sourceUuid: A1,
            sourceNumber: '1001',
            partnerName: 'Alpha Trade',
            currency: 'RUB',
            factBase: 600,
            ratePercent: 3,
            settledBefore: 2000,
            amount: 18000,
            erpTransferStatus: 'posted',
            erpId: 'erp-1',
            erpTransferNote: 'DOC-1',
        });
    });

    it('is null for an unknown settlement', async () => {
        expect(await service.settlement(ctx, A3)).toBeNull();
    });
});

describe('RebateRegisterService mine and department switch', () => {
    const numbers = async (
        owners: string[] | null,
        filter?: Record<string, unknown>,
    ): Promise<unknown[]> =>
        (await service.agreements(ctx, { filter, sort: { number: 'ASC' } }, owners)).items.map(
            r => r.number,
        );

    it('keeps only the records of the given owners, and nothing for nobody', async () => {
        expect(await numbers(null)).toEqual(['1001', '1002', '1003']);
        expect(await numbers(['1'])).toEqual(['1001']);
        expect(await numbers(['1', '99'])).toEqual(['1001']);
        expect(await numbers(['99'])).toEqual([]);
        expect(await numbers([])).toEqual([]);
        expect((await service.settlements(ctx, {}, ['1'])).totalItems).toBe(2);
        expect((await service.settlements(ctx, {}, [])).totalItems).toBe(0);
    });

    it('is ANDed with the filter of the user, so it never widens it', async () => {
        expect(await numbers(['1'], { status: { eq: 'draft' } })).toEqual([]);
        expect(await numbers(['1'], { number: { eq: '1001' } })).toEqual(['1001']);
    });
});
