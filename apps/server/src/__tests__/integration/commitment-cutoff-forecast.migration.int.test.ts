import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CommitmentCutoffForecast1791869000000 } from '../../migrations/1791869000000-commitment-cutoff-forecast';

const { schema, extra } = testSchemaOptions('commitment_cutoff_migration');
let db: DataSource;

async function run(direction: 'up' | 'down'): Promise<void> {
    const runner = db.createQueryRunner();
    try {
        await new CommitmentCutoffForecast1791869000000()[direction](runner);
    } finally {
        await runner.release();
    }
}

const tableExists = async (): Promise<boolean> =>
    (
        await db.query(
            `SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name = 'contract_commitment_cutoff'`,
            [schema],
        )
    ).length > 0;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE contract_commitment_fact (id serial PRIMARY KEY)`);
    await db.query(
        `CREATE TABLE notification_type_setting (id serial PRIMARY KEY, uuid uuid, code varchar UNIQUE, "enabledFrom" date)`,
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

describe('commitment cut-off and forecast migration', () => {
    it('creates the cut-off table with one row per commitment and month, the fact columns and the types, and reverts', async () => {
        await run('up');
        expect(await tableExists()).toBe(true);
        await db.query(
            `INSERT INTO contract_commitment_cutoff (uuid, "commitmentId", month, "cutoffDate", state, consumed, "planToDate", projected)
             VALUES (gen_random_uuid(), 1, '2026-03-01', '2026-03-25', 'ON_TRACK', 1, 1, 1)`,
        );
        await expect(
            db.query(
                `INSERT INTO contract_commitment_cutoff (uuid, "commitmentId", month, "cutoffDate", state, consumed, "planToDate", projected)
                 VALUES (gen_random_uuid(), 1, '2026-03-01', '2026-03-26', 'ON_TRACK', 1, 1, 1)`,
            ),
        ).rejects.toThrow();
        await db.query(
            `UPDATE contract_commitment_fact SET "forecastRatio" = 0.5, "lastForecastNoticeAt" = now()`,
        );
        const codes = await db.query(`SELECT code FROM notification_type_setting ORDER BY code`);
        expect(codes.map((r: { code: string }) => r.code)).toEqual([
            'contract-commitment-forecast',
            'contract-commitment-forecast-client',
        ]);
        const names = await db.query(
            `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = 'contract_commitment_cutoff' ORDER BY indexname`,
            [schema],
        );
        expect(names.map((r: { indexname: string }) => r.indexname)).toEqual([
            'IDX_66c2a928a6428815c2f2c36d07',
            'IDX_contract_commitment_cutoff_month',
            'PK_869155337e786577038c282f086',
        ]);
        await run('down');
        expect(await tableExists()).toBe(false);
        expect(await db.query(`SELECT code FROM notification_type_setting`)).toEqual([]);
    });
});
