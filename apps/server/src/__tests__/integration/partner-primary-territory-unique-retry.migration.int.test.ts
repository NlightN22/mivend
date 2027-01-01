import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PartnerPrimaryTerritoryUniqueRetry1791901000000 } from '../../migrations/1791901000000-partner-primary-territory-unique-retry';

const { schema, extra } = testSchemaOptions('partner_primary_unique_retry_migration');
let dataSource: DataSource;

const indexes = async (): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = 'partner_territory_member' ORDER BY indexname`,
            [schema],
        )
    ).map((r: { indexname: string }) => r.indexname);

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new PartnerPrimaryTerritoryUniqueRetry1791901000000()[direction](runner);
    } finally {
        await runner.release();
    }
};

const seed = (partnerId: number, territoryId: number, channelId: number): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO partner_territory_member ("partnerId", "territoryId", "channelId", kind, "validFrom") VALUES ($1, $2, $3, 'primary', '2026-01-01')`,
        [partnerId, territoryId, channelId],
    );

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
});

beforeEach(async () => {
    await dataSource.query(`DROP TABLE IF EXISTS partner_territory_member`);
    await dataSource.query(
        `CREATE TABLE partner_territory_member (id serial PRIMARY KEY, "partnerId" int, "territoryId" int, "channelId" int, kind varchar, "validFrom" date, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE UNIQUE INDEX "IDX_partner_territory_member_open" ON partner_territory_member ("partnerId", "channelId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('retry of the one open primary territory per partner index (#555)', () => {
    it('creates the index once the duplicates are resolved, after an earlier run that skipped it', async () => {
        await seed(1, 10, 1);
        await seed(1, 20, 2);
        await run('up');
        expect(await indexes()).not.toContain('IDX_partner_territory_member_open_partner');
        await dataSource.query(
            `UPDATE partner_territory_member SET "validTo" = '2027-01-01' WHERE "territoryId" = 20`,
        );
        await run('up');
        expect(await indexes()).toContain('IDX_partner_territory_member_open_partner');
        expect(await indexes()).not.toContain('IDX_partner_territory_member_open');
    });

    it('changes nothing on a database that already holds the new index and not the old one (prod after the run)', async () => {
        await seed(1, 10, 1);
        await dataSource.query(`DROP INDEX "IDX_partner_territory_member_open"`);
        await dataSource.query(
            `CREATE UNIQUE INDEX "IDX_partner_territory_member_open_partner" ON partner_territory_member ("partnerId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
        );
        const before = await indexes();
        await run('up');
        expect(await indexes()).toEqual(before);
    });
});
