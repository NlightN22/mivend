import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { OPEN_GRANT_REQUEST_SQL } from '../seed-delivery/open-grant-request.sql';

const { schema, extra } = testSchemaOptions('seed_open_grant');
let ds: DataSource;

beforeAll(async () => {
    await createTestSchema(schema);
    ds = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await ds.initialize();
    await ds.query(`CREATE TABLE discount_grant_request (id serial primary key, payload jsonb)`);
    await ds.query(
        `CREATE TABLE external_grant_approval_request (id serial primary key, "grantRequestId" int,
            "documentUuid" uuid, "documentKey" varchar, "documentVersion" int, "idempotencyKey" varchar, status varchar)`,
    );
    await ds.query(
        `INSERT INTO discount_grant_request (payload) VALUES ('{"justification":"g","percent":5}'), ('{"justification":"k","percent":7}')`,
    );
    await ds.query(
        `INSERT INTO external_grant_approval_request ("grantRequestId", "documentUuid", "documentKey", "documentVersion", "idempotencyKey", status)
         VALUES (1, '11111111-1111-4111-8111-111111111111', NULL, 1, 'k1', 'sent'),
                (2, '22222222-2222-4222-8222-222222222222', '22222222-2222-4222-8222-222222222222:floor', 3, 'k2', 'sent')`,
    );
});

afterAll(async () => {
    await ds.destroy();
    await dropTestSchema(schema);
});

describe('seed query for an open grant request (real Postgres)', () => {
    it('returns the document uuid when the request has no document key', async () => {
        const rows = await ds.query(OPEN_GRANT_REQUEST_SQL, ['g', 5]);
        expect(rows).toEqual([
            {
                documentUuid: '11111111-1111-4111-8111-111111111111',
                documentVersion: 1,
                idempotencyKey: 'k1',
            },
        ]);
    });

    it('returns the document key when the request has one', async () => {
        const rows = await ds.query(OPEN_GRANT_REQUEST_SQL, ['k', 7]);
        expect(rows[0]).toMatchObject({
            documentUuid: '22222222-2222-4222-8222-222222222222:floor',
            documentVersion: 3,
        });
    });
});
