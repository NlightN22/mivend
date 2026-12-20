import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { LimitChangeContractDependent } from '../../limit-change/limit-change-contract-dependent';

const { schema, extra } = testSchemaOptions('limit_change_contract_dependent');
let db: DataSource;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    await db.query(`CREATE TABLE contract_limit_change_target ("contractId" int, "open" boolean)`);
    await db.query(`INSERT INTO contract_limit_change_target VALUES (5, true), (6, false)`);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

describe('limit change requests holding a contract open', () => {
    it('counts only an open target', async () => {
        const dependent = new LimitChangeContractDependent(createTestConnection(db), {} as never);
        await expect(dependent.isOpen(testRequestContext, 5)).resolves.toBe(true);
        await expect(dependent.isOpen(testRequestContext, 6)).resolves.toBe(false);
    });
});
