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

import { SpecialTermsContractDependent } from '../../special-terms-contract-dependent';

const { schema, extra } = testSchemaOptions('special_terms_contract_dependent');
let db: DataSource;
let dependent: SpecialTermsContractDependent;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    await db.query(`CREATE TABLE contract_commitment (id int, "contractId" int)`);
    await db.query(`CREATE TABLE discount_registry_entry ("contractCommitmentId" int,
        status varchar, "stoppedAt" timestamp, "validTo" timestamp)`);
    await db.query(`INSERT INTO contract_commitment VALUES (1, 5)`);
    dependent = new SpecialTermsContractDependent(createTestConnection(db), {} as never);
});

beforeEach(async () => {
    await db.query('TRUNCATE discount_registry_entry');
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

describe('special terms holding a contract open', () => {
    it.each<[string, string | null, string | null, boolean]>([
        ['pending', null, '2027-02-01', true],
        ['materialized', null, '2027-03-01', true],
        ['materialized', null, null, true],
        ['materialized', null, '2026-12-31', false],
        ['materialized', '2026-12-01', '2027-03-01', false],
        ['rejected', null, '2027-03-01', false],
        ['pending', null, '2027-01-15', false],
        ['materialized', null, '2027-01-15', false],
    ])('%s, stopped %s, valid to %s: %s', async (status, stoppedAt, validTo, open) => {
        await db.query(`INSERT INTO discount_registry_entry VALUES (1, $1, $2, $3)`, [
            status,
            stoppedAt,
            validTo,
        ]);
        await expect(
            dependent.isOpen(testRequestContext, 5, '2026-12-31', '2027-02-01'),
        ).resolves.toBe(open);
        await expect(
            dependent.isOpen(testRequestContext, 6, '2026-12-31', '2027-02-01'),
        ).resolves.toBe(false);
    });
});
