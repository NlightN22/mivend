import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PartnerPrimaryTerritoryUnique1791899000000 } from '../../migrations/1791899000000-partner-primary-territory-unique';

const { schema, extra } = testSchemaOptions('partner_primary_unique_migration');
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
        await new PartnerPrimaryTerritoryUnique1791899000000()[direction](runner);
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

describe('one open primary territory per partner (#555)', () => {
    it('swaps the index when no partner holds two open primaries, and runs twice', async () => {
        await seed(1, 10, 1);
        await seed(2, 20, 2);
        await run('up');
        await run('up');
        expect(await indexes()).toContain('IDX_partner_territory_member_open_partner');
        expect(await indexes()).not.toContain('IDX_partner_territory_member_open');
        await expect(seed(1, 11, 2)).rejects.toThrow(/IDX_partner_territory_member_open_partner/);
    });

    it('changes nothing and writes nothing while a dual-segment partner exists', async () => {
        await seed(1, 10, 1);
        await seed(1, 20, 2);
        await run('up');
        expect(await indexes()).toContain('IDX_partner_territory_member_open');
        expect(await indexes()).not.toContain('IDX_partner_territory_member_open_partner');
        expect(
            await dataSource.query(`SELECT count(*)::int AS n FROM partner_territory_member`),
        ).toEqual([{ n: 2 }]);
    });

    it('goes down to the per partner and channel index', async () => {
        await run('up');
        await run('down');
        expect(await indexes()).toContain('IDX_partner_territory_member_open');
        expect(await indexes()).not.toContain('IDX_partner_territory_member_open_partner');
    });
});
