import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { IntegrationOutboxEntry } from '../../../entities/integration-outbox-entry.entity';
import { latestSkipReasons } from '../../../rebate-settlement-skip-reason';

// Real Postgres; rows are written the way the gateway writes them (skipped row with the subject, then a built event).
const { schema, extra } = testSchemaOptions('erp_rebate_skip');
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
let db: DataSource;

const write = (
    uuid: string,
    status: string,
    reason: string | null,
    type?: string,
): Promise<unknown> =>
    db.query(
        `INSERT INTO integration_outbox (event_id, event_type, payload, status, last_error)
         VALUES (gen_random_uuid(), 'rebate-settlement.ready', $1, $2, $3)`,
        [JSON.stringify({ settlementUuid: uuid, ...(type ? { type } : {}) }), status, reason],
    );
const reasons = (...uuids: string[]): Promise<Map<string, string>> =>
    latestSkipReasons(createTestConnection(db), testRequestContext, uuids);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [IntegrationOutboxEntry],
        synchronize: true,
    });
    await db.initialize();
});

afterEach(() => db.query(`TRUNCATE integration_outbox RESTART IDENTITY`));

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

describe('latest skip reason of rebate settlements', () => {
    it('a skip then a rebuilt event that was sent leaves no reason', async () => {
        await write(A, 'skipped', 'the settlement has no lines');
        expect((await reasons(A)).get(A)).toBe('the settlement has no lines');
        await write(A, 'published', null, 'ready');
        expect((await reasons(A)).has(A)).toBe(false);
    });

    it('a newer skip replaces an older one and one read serves several settlements', async () => {
        await write(A, 'skipped', 'the settlement has no lines');
        await write(A, 'skipped', 'no organization has an amount to pay');
        await write(B, 'pending', null, 'ready');
        const found = await reasons(A, B);
        expect(found.get(A)).toBe('no organization has an amount to pay');
        expect(found.has(B)).toBe(false);
    });
});
