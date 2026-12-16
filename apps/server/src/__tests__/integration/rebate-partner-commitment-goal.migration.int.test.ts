import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebatePartnerCommitmentGoal1791810500000 } from '../../migrations/1791810500000-rebate-partner-commitment-goal';

const { schema, extra } = testSchemaOptions('rebate_goal_migration');
let db: DataSource;
const CC = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const qr = db.createQueryRunner();
    try {
        await new RebatePartnerCommitmentGoal1791810500000()[direction](qr);
    } finally {
        await qr.release();
    }
};
const agreement = async (n: string): Promise<Record<string, unknown>> =>
    (await db.query(`SELECT "goalAmount" FROM rebate_agreement WHERE number = $1`, [n]))[0];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE contract (id serial primary key, currency varchar)`);
    await db.query(
        `CREATE TABLE contract_commitment (id serial primary key, uuid uuid, "contractId" int, kind varchar, target numeric(18,3))`,
    );
    await db.query(
        `CREATE TABLE rebate_program (id serial primary key, uuid uuid, currency varchar)`,
    );
    await db.query(
        `CREATE TABLE rebate_agreement (id serial primary key, number varchar, currency varchar, "goalAmount" bigint, "goalCommitmentUuid" uuid)`,
    );
    await db.query(
        `CREATE TABLE rebate_program_participation (id serial primary key, "programUuid" uuid, "goalAmount" bigint, "commitmentUuid" uuid)`,
    );
    await db.query(`INSERT INTO contract (currency) VALUES ('RUB'), ('EUR')`);
    await db.query(
        `INSERT INTO contract_commitment (uuid, "contractId", kind, target) VALUES ($1, 1, 'amount', 1250.5), ($2, 1, 'volume', 40)`,
        CC,
    );
    await db.query(`INSERT INTO rebate_program (uuid, currency) VALUES ($1, 'RUB')`, [CC[0]]);
    await db.query(
        `INSERT INTO rebate_agreement (number, currency, "goalCommitmentUuid") VALUES ('1', 'RUB', $1), ('2', 'RUB', $2), ('3', 'EUR', $1), ('4', 'RUB', NULL)`,
        CC,
    );
    await db.query(
        `INSERT INTO rebate_program_participation ("programUuid", "commitmentUuid") VALUES ($1, $1)`,
        [CC[0]],
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

describe('rebate partner commitment goal migration (real Postgres)', () => {
    it('turns a contract commitment link into a typed figure, only where the target is known', async () => {
        await run('up');
        await run('up');
        expect((await agreement('1')).goalAmount).toBe('125050');
        expect((await agreement('2')).goalAmount).toBeNull();
        expect((await agreement('3')).goalAmount).toBeNull();
        expect((await agreement('4')).goalAmount).toBeNull();
        const [x] = await db.query(
            `SELECT "goalAmount", "goalPartnerCommitmentUuid" FROM rebate_program_participation`,
        );
        expect(x).toEqual({ goalAmount: '125050', goalPartnerCommitmentUuid: null });
    });

    it('goes down to the old columns and keeps the typed figures', async () => {
        await run('down');
        const columns: Array<{ column_name: string }> = await db.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name IN ('rebate_agreement', 'rebate_program_participation')`,
            [schema],
        );
        const names = columns.map(c => c.column_name);
        expect(names).toEqual(expect.arrayContaining(['goalCommitmentUuid', 'commitmentUuid']));
        expect(names).not.toContain('goalSnapshotAmount');
        expect((await agreement('1')).goalAmount).toBe('125050');
    });
});
