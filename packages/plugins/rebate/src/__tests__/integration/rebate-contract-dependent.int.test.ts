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
        `CREATE TABLE rebate_agreement (id serial, uuid uuid, status varchar, "periodTo" date, "updatedAt" timestamp)`,
    );
    await db.query(
        `CREATE TABLE rebate_agreement_contract ("agreementUuid" uuid, "contractId" int)`,
    );
    await db.query(`CREATE TABLE contract (id int, "isActive" boolean, "autoRenewal" boolean,
        "finishedOn" date, "validTo" date)`);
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
        ['active', true],
        ['suspended', true],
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
        await insert('active', '2027-12-31');
        await db.query(`INSERT INTO rebate_agreement_contract VALUES ($1, 5), ($1, 7)`, [
            AGREEMENT,
        ]);
        await db.query(`INSERT INTO contract VALUES (7, $1, false, $2, $3)`, [
            isActive,
            finishedOn,
            validTo,
        ]);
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
