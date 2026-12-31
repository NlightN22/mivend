import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractTypeNoAutoRenewal1791888000000 } from '../../migrations/1791888000000-contract-type-no-auto-renewal';

const { schema, extra } = testSchemaOptions('contract_type_no_auto_renewal_migration');
let dataSource: DataSource;

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new ContractTypeNoAutoRenewal1791888000000()[direction](runner);
    } finally {
        await runner.release();
    }
};

beforeAll(async () => {
    vi.stubEnv('INSTANCE_NUMBER_CODE', '001');
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(`
        CREATE TABLE contract_type_setting (id serial PRIMARY KEY, code varchar NOT NULL, "nonCredit" boolean NOT NULL DEFAULT false);
        CREATE TABLE contract (id serial PRIMARY KEY, "contractType" varchar, "autoRenewal" boolean NOT NULL DEFAULT false, "renewalNoticeDays" int, version int NOT NULL DEFAULT 1);
        CREATE SEQUENCE mivend_number_seq_contract_amendment START 1;
        CREATE TABLE contract_amendment (id serial PRIMARY KEY, uuid uuid NOT NULL, number varchar NOT NULL, "contractId" int NOT NULL, "effectiveFrom" date NOT NULL, type varchar NOT NULL, "beforeValues" jsonb NOT NULL, "afterValues" jsonb NOT NULL, reason varchar(1000), "batchUuid" uuid, "createdByAdministratorId" varchar);
        INSERT INTO contract_type_setting (code, "nonCredit") VALUES ('loan', true), ('plain', false);
        INSERT INTO contract ("contractType", "autoRenewal", "renewalNoticeDays") VALUES
            ('loan', true, 30), ('loan', false, NULL), ('plain', true, 14), ('unlisted', true, 7), ('loan', true, 60);
    `);
});

afterAll(async () => {
    vi.unstubAllEnvs();
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('contract types that do not renew (#550)', () => {
    it('refuses to run without the instance number code, so no amendment number lacks its prefix', async () => {
        vi.stubEnv('INSTANCE_NUMBER_CODE', '');
        await expect(run('up')).rejects.toThrow('INSTANCE_NUMBER_CODE');
        vi.stubEnv('INSTANCE_NUMBER_CODE', '001');
    });

    it('switches the flag off for the non-credit types only and leaves other types allowed', async () => {
        await run('up');
        expect(
            await dataSource.query(
                `SELECT code, "autoRenewalAllowed" FROM contract_type_setting ORDER BY code`,
            ),
        ).toEqual([
            { code: 'loan', autoRenewalAllowed: false },
            { code: 'plain', autoRenewalAllowed: true },
        ]);
    });

    it('takes existing contracts of those types out of auto-renewal with one journal entry each', async () => {
        const contracts = await dataSource.query(
            `SELECT id, "contractType", "autoRenewal", "renewalNoticeDays", version FROM contract ORDER BY id`,
        );
        expect(contracts).toEqual([
            {
                id: 1,
                contractType: 'loan',
                autoRenewal: false,
                renewalNoticeDays: null,
                version: 2,
            },
            {
                id: 2,
                contractType: 'loan',
                autoRenewal: false,
                renewalNoticeDays: null,
                version: 1,
            },
            { id: 3, contractType: 'plain', autoRenewal: true, renewalNoticeDays: 14, version: 1 },
            {
                id: 4,
                contractType: 'unlisted',
                autoRenewal: true,
                renewalNoticeDays: 7,
                version: 1,
            },
            {
                id: 5,
                contractType: 'loan',
                autoRenewal: false,
                renewalNoticeDays: null,
                version: 2,
            },
        ]);
        const journal = await dataSource.query(
            `SELECT "contractId", number, type, "beforeValues", "afterValues", reason FROM contract_amendment ORDER BY "contractId"`,
        );
        expect(journal).toHaveLength(2);
        expect(journal[0]).toMatchObject({
            contractId: 1,
            type: 'terms-change',
            beforeValues: { autoRenewal: true, renewalNoticeDays: 30 },
            afterValues: { autoRenewal: false, renewalNoticeDays: null },
            reason: 'Auto-renewal is not provided for this contract type',
        });
        expect(journal[1]).toMatchObject({
            contractId: 5,
            beforeValues: { renewalNoticeDays: 60 },
        });
        expect(new Set(journal.map((j: { number: string }) => j.number)).size).toBe(2);
        expect(journal.every((j: { number: string }) => /^001\d{7}$/.test(j.number))).toBe(true);
    });

    it('down removes the flag column', async () => {
        await run('down');
        const columns = await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'contract_type_setting'`,
            [schema],
        );
        expect(columns.map((c: { column_name: string }) => c.column_name)).not.toContain(
            'autoRenewalAllowed',
        );
    });
});
