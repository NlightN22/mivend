import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { countedUntil } from '../../signed-documents/rebate-contract-cuts';
import { RebateContractDependent } from '../../signed-documents/rebate-contract-dependent';

const AGREEMENT = '00000000-0000-4000-8000-000000000001';
const { schema, extra } = testSchemaOptions('rebate_contract_dependent');
let db: DataSource;
let dependent: RebateContractDependent;
let accrued: string[] = [];
let accrualFails = false;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    await db.query(
        `CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, id serial, uuid uuid, status varchar, "periodFrom" date DEFAULT '2027-01-01', "periodTo" date, "updatedAt" timestamp)`,
    );
    await db.query(
        `CREATE TABLE rebate_agreement_contract ("agreementUuid" uuid, "contractId" int, "endedOn" date)`,
    );
    await db.query(`CREATE TABLE contract (id int, "isActive" boolean, "autoRenewal" boolean,
        "finishedOn" date, "validTo" date, "updatedAt" timestamp DEFAULT now(), "counterpartyId" varchar DEFAULT '1')`);
    dependent = new RebateContractDependent(
        createTestConnection(db),
        {} as never,
        {
            accrue: async (_ctx: unknown, uuid: string, asOf: string) => {
                accrued.push(`${uuid}:${asOf}`);
                if (accrualFails) throw new Error('analytics down');
                return 'booked';
            },
        } as never,
        {} as never,
    );
});

beforeEach(async () => {
    await db.query('TRUNCATE rebate_agreement, rebate_agreement_contract, contract');
    accrued = [];
    accrualFails = false;
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

const TODAY = '2027-02-01';
const insert = (status: string, periodTo: string): Promise<unknown> =>
    db.query(`INSERT INTO rebate_agreement (uuid, status, "periodTo") VALUES ($1, $2, $3)`, [
        AGREEMENT,
        status,
        periodTo,
    ]);
const statusNow = async (): Promise<string> =>
    (await db.query(`SELECT status FROM rebate_agreement`))[0].status;

describe('agreements whose period is over', () => {
    it.each([
        ['active', 'ended', 1],
        ['suspended', 'ended', 1],
        ['approval', 'approval', 0],
        ['draft', 'draft', 0],
    ])('%s becomes %s', async (status, after, closed) => {
        await insert(status, '2027-01-31');
        await expect(dependent.closeExpired(testRequestContext, TODAY)).resolves.toBe(closed);
        expect(await statusNow()).toBe(after);
        expect(accrued).toEqual(closed ? [`${AGREEMENT}:2027-01-31`] : []);
    });

    it('leaves one whose period still runs, and ends one even when the tail accrual fails', async () => {
        await insert('active', TODAY);
        await expect(dependent.closeExpired(testRequestContext, TODAY)).resolves.toBe(0);
        accrualFails = true;
        await db.query(`UPDATE rebate_agreement SET "periodTo" = '2027-01-01'`);
        await expect(dependent.closeExpired(testRequestContext, TODAY)).resolves.toBe(1);
    });

    it('never holds a contract', async () => {
        await insert('approval', '2027-01-31');
        await db.query(`INSERT INTO rebate_agreement_contract VALUES ($1, 5)`, [AGREEMENT]);
        await expect(dependent.isOpen(testRequestContext, 5, TODAY)).resolves.toBe(false);
    });
});

describe('rebate agreements holding a contract open', () => {
    it.each([
        ['draft', false],
        ['checking', true],
        ['approval', true],
        ['active', false],
        ['suspended', false],
        ['ended', false],
    ])('a %s agreement: %s', async (status, open) => {
        await insert(status, '2027-12-31');
        await db.query(`INSERT INTO rebate_agreement_contract VALUES ($1, 5)`, [AGREEMENT]);
        await expect(dependent.isOpen(testRequestContext, 5, TODAY)).resolves.toBe(open);
        await expect(dependent.isOpen(testRequestContext, 6, TODAY)).resolves.toBe(false);
    });
});

describe('an agreement with several covered contracts', () => {
    const other = async (isActive: boolean, finishedOn: string | null, validTo: string) => {
        await insert('approval', '2027-12-31');
        await db.query(`INSERT INTO rebate_agreement_contract VALUES ($1, 5), ($1, 7)`, [
            AGREEMENT,
        ]);
        await db.query(
            `INSERT INTO contract (id, "isActive", "autoRenewal", "finishedOn", "validTo") VALUES (7, $1, false, $2, $3)`,
            [isActive, finishedOn, validTo],
        );
    };

    it('does not hold the ended one while another covered contract is live', async () => {
        await other(true, null, '2027-12-31');
        await expect(dependent.isOpen(testRequestContext, 5, TODAY)).resolves.toBe(false);
    });

    it.each<[string, boolean, string | null, string]>([
        ['terminated', false, null, '2027-12-31'],
        ['finished', true, '2027-01-31', '2027-01-31'],
        ['past its term', true, null, '2027-01-31'],
    ])('holds it when the other one is %s', async (_name, isActive, finishedOn, validTo) => {
        await other(isActive, finishedOn, validTo);
        await expect(dependent.isOpen(testRequestContext, 5, TODAY)).resolves.toBe(true);
    });
});

describe('an agreement left without a live covered contract', () => {
    const contract = (id: number, counterparty: string, finishedOn: string | null) =>
        db.query(
            `WITH c AS (INSERT INTO contract (id, "isActive", "autoRenewal", "finishedOn", "validTo", "counterpartyId")
                VALUES ($1, true, false, $2, COALESCE($2::date, '2027-12-31'), $3))
             INSERT INTO rebate_agreement_contract ("agreementUuid", "contractId") VALUES ($4, $1)`,
            [id, finishedOn, counterparty, AGREEMENT],
        );
    const periodTo = async (): Promise<string> =>
        (await db.query(`SELECT "periodTo"::text AS d FROM rebate_agreement`))[0].d;

    it('ends at the last contract end, after booking the tail', async () => {
        await insert('active', '2027-12-31');
        await contract(5, '1', '2027-01-10');
        await contract(7, '2', '2027-01-20');
        await expect(dependent.closeExpired(testRequestContext, TODAY)).resolves.toBe(1);
        expect([await statusNow(), await periodTo()]).toEqual(['ended', '2027-01-20']);
        expect(accrued).toEqual([`${AGREEMENT}:2027-01-20`]);
    });

    it('stays while one covered contract is live, and cuts only the counterparty that has none', async () => {
        await insert('active', '2027-12-31');
        await contract(5, '1', '2027-01-10');
        await contract(7, '2', null);
        await contract(8, '1', '2027-01-15');
        await expect(dependent.closeExpired(testRequestContext, TODAY)).resolves.toBe(0);
        await expect(
            countedUntil(createTestConnection(db), testRequestContext, AGREEMENT),
        ).resolves.toEqual({ '1': '2027-01-15' });
    });

    it('keeps the day a termination was first seen, whatever re-sends the contract later', async () => {
        await insert('active', '2027-12-31');
        await contract(5, '1', null);
        await contract(7, '2', null);
        await db.query(`UPDATE contract SET "isActive" = false WHERE id = 5`);
        await dependent.closeExpired(testRequestContext, TODAY);
        await db.query(`UPDATE contract SET "updatedAt" = now() + interval '1 year'`);
        await dependent.closeExpired(testRequestContext, '2027-03-01');
        const cuts = () => countedUntil(createTestConnection(db), testRequestContext, AGREEMENT);
        await expect(cuts()).resolves.toEqual({ '1': TODAY });
        await db.query(`UPDATE contract SET "isActive" = true WHERE id = 5`);
        await dependent.closeExpired(testRequestContext, '2027-03-02');
        await expect(cuts()).resolves.toEqual({});
    });

    it('keeps an early termination day after the term of the contract has passed', async () => {
        await insert('approval', '2027-12-31');
        await contract(5, '1', null);
        await db.query(`UPDATE contract SET "isActive" = false, "validTo" = '2020-12-31'`);
        await dependent.closeExpired(testRequestContext, '2020-03-01');
        await db.query(`UPDATE contract SET "finishedOn" = "validTo"`);
        await expect(
            countedUntil(createTestConnection(db), testRequestContext, AGREEMENT),
        ).resolves.toEqual({ '1': '2020-03-01' });
    });

    it('is left alone without a covered contracts list', async () => {
        await insert('active', '2027-12-31');
        await expect(dependent.closeExpired(testRequestContext, TODAY)).resolves.toBe(0);
    });
});
