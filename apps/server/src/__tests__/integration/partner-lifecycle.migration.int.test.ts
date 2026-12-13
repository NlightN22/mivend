import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PartnerLifecycle1791806700000 } from '../../migrations/1791806700000-partner-lifecycle';
import { PartnerFollowupTask1791806800000 } from '../../migrations/1791806800000-partner-followup-task';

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
        await new PartnerFollowupTask1791806800000().up(runner);
    } finally {
        await runner.release();
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('partner follow-up migration', () => {
    it('gives every seeded reason a business title and the record its outcome columns', async () => {
        const titles = await dataSource.query(`SELECT code, title FROM partner_lifecycle_reason`);
        expect(titles.every((r: { title: string }) => r.title.length > 0)).toBe(true);
        const columns = await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'partner_lifecycle_record'`,
        );
        const names = columns.map((c: { column_name: string }) => c.column_name);
        expect(names).toEqual(expect.arrayContaining(['followUpOutcome', 'followUpClosedAt']));
    });

    it('allows one task row per business key', async () => {
        const insert = (): Promise<unknown> =>
            dataSource.query(
                `INSERT INTO external_partner_followup_task (uuid, "recordUuid", "ownerErpId", "businessKey") VALUES (gen_random_uuid(), gen_random_uuid(), 'm', 'key-1')`,
            );
        await expect(insert()).resolves.toBeDefined();
        await expect(insert()).rejects.toThrow();
    });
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
