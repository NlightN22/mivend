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

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement (uuid uuid, status varchar)`);
    await db.query(
        `CREATE TABLE rebate_agreement_contract ("agreementUuid" uuid, "contractId" int)`,
    );
    dependent = new RebateContractDependent(createTestConnection(db), {} as never);
});

beforeEach(async () => {
    await db.query('TRUNCATE rebate_agreement, rebate_agreement_contract');
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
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
        await db.query(`INSERT INTO rebate_agreement VALUES ($1, $2)`, [AGREEMENT, status]);
        await db.query(`INSERT INTO rebate_agreement_contract VALUES ($1, 5)`, [AGREEMENT]);
        await expect(dependent.isOpen(testRequestContext, 5)).resolves.toBe(open);
        await expect(dependent.isOpen(testRequestContext, 6)).resolves.toBe(false);
    });
});
