import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PartnerLifecycle1791806700000 } from '../../migrations/1791806700000-partner-lifecycle';

const { schema, extra } = testSchemaOptions('partner_lifecycle_migration');
let dataSource: DataSource;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    const runner = dataSource.createQueryRunner();
    try {
        await new PartnerLifecycle1791806700000().up(runner);
    } finally {
        await runner.release();
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('partner lifecycle migration', () => {
    it('seeds one current method version with the ADR defaults', async () => {
        const rows = await dataSource.query(`SELECT * FROM partner_lifecycle_method`);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            version: 1,
            isCurrent: true,
            windowDays: 90,
            lostAfterDays: 365,
            newWithinDays: 90,
            decliningPercent: 50,
            recoveredHoldDays: 90,
        });
    });

    it('seeds the reasons by code, all active', async () => {
        const rows = await dataSource.query(
            `SELECT code, "isActive" FROM partner_lifecycle_reason ORDER BY "sortOrder"`,
        );
        expect(rows).toHaveLength(10);
        expect(rows.every((r: { isActive: boolean }) => r.isActive)).toBe(true);
        expect(rows.map((r: { code: string }) => r.code)).toContain('other');
    });

    it('refuses a second current method and an out-of-range method', async () => {
        const insert = (current: boolean, version: number, window: number): Promise<unknown> =>
            dataSource.query(
                `INSERT INTO partner_lifecycle_method (uuid, version, "isCurrent", "windowDays", "lostAfterDays", "newWithinDays", "decliningPercent", "recoveredHoldDays")
                 VALUES (gen_random_uuid(), $1, $2, $3, 365, 90, 50, 90)`,
                [version, current, window],
            );
        await expect(insert(true, 2, 60)).rejects.toThrow();
        await expect(insert(false, 3, 3)).rejects.toThrow();
        await expect(insert(false, 4, 60)).resolves.toBeDefined();
    });

    it('refuses an unknown state and a second state row of one partner', async () => {
        const state = (partnerId: number, name: string): Promise<unknown> =>
            dataSource.query(
                `INSERT INTO partner_lifecycle_state (uuid, "partnerId", state, since, "methodId", "computedAt", facts)
                 VALUES (gen_random_uuid(), $1, $2, '2026-12-13', 1, now(), '{}')`,
                [partnerId, name],
            );
        await expect(state(1, 'sleeping')).rejects.toThrow();
        await expect(state(1, 'active')).resolves.toBeDefined();
        await expect(state(1, 'lost')).rejects.toThrow();
    });
});
