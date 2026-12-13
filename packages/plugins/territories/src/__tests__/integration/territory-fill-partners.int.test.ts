import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';
import { dropTestSchema, installCounterpartyPartnerMirror } from 'shared';

import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { MEMBER_BATCH_LIMIT } from '../../member-limits';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the partner is the unit of a fill; counts, scope and the statement count are decided in SQL.
let f: Fixture;
let b2bA: number;

const countIn = (territoryId: number): Promise<number> =>
    f.dataSource.getRepository(PartnerTerritoryMember).countBy({ territoryId });

const seedCounterparties = (n: number): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO counterparty ("erpId", "legalName", "shortName", "isActive")
         SELECT 'bulk-' || i, 'Bulk ' || i, 'Bulk ' || i, true FROM generate_series(1, $1) i`,
        [n],
    );

beforeAll(async () => {
    f = await createFixture('territories_fill_partners');
    await installCounterpartyPartnerMirror(f.dataSource);
});

beforeEach(async () => {
    await f.reset();
    b2bA = Number((await f.territory('a', 'dept-1', 'b2b')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory fill by partner', () => {
    it('fills a partner once however many matching counterparties it has', async () => {
        const [a, b] = [
            Number((await f.counterparty(true)).id),
            Number((await f.counterparty(true)).id),
        ];
        await f.dataSource.query(
            `UPDATE partner_counterparty SET "partnerId" = (SELECT "partnerId" FROM partner_counterparty WHERE "counterpartyId" = $1)
              WHERE "counterpartyId" = $2`,
            [a, b],
        );
        const preview = await f.fill.preview(f.ctx, b2bA, {}, {});
        expect(preview).toMatchObject({ totalMatching: 1, addableCount: 1 });
        expect(preview.items).toHaveLength(1);
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 1)).toBe(1);
        expect(await countIn(b2bA)).toBe(1);
    });

    it('skips a counterparty with no open link and an inactive or merged partner', async () => {
        const [none, dead, merged] = [
            Number((await f.counterparty(true)).id),
            Number((await f.counterparty(true)).id),
            Number((await f.counterparty(true)).id),
        ];
        await f.counterparty(true);
        await f.dataSource.query(`DELETE FROM partner_counterparty WHERE "counterpartyId" = $1`, [
            none,
        ]);
        await f.dataSource.query(
            `UPDATE partner SET status = 'inactive' WHERE id = (SELECT "partnerId" FROM partner_counterparty WHERE "counterpartyId" = $1)`,
            [dead],
        );
        await f.dataSource.query(
            `UPDATE partner SET "retiredIntoPartnerId" = 1 WHERE id = (SELECT "partnerId" FROM partner_counterparty WHERE "counterpartyId" = $1)`,
            [merged],
        );
        expect((await f.fill.preview(f.ctx, b2bA, {}, {})).totalMatching).toBe(1);
    });

    it('fills only partners inside the caller partner scope', async () => {
        await f.counterparty(true);
        const mine = Number((await f.counterparty(true)).id);
        await f.dataSource.query(
            `INSERT INTO "staff_position" ("uuid", "name", "administratorId") VALUES (gen_random_uuid(), '5', '5');
             INSERT INTO "partner_owner_assignment" ("uuid", "partnerId", "positionId", "validFrom")
             SELECT gen_random_uuid(), pc."partnerId", (SELECT "id" FROM "staff_position" WHERE "administratorId" = '5'), CURRENT_DATE
             FROM partner_counterparty pc WHERE pc."counterpartyId" = ${mine}`,
        );
        f.partners.scope.all = false;
        f.partners.scope.administratorIds = ['5'];
        expect((await f.fill.preview(f.ctx, b2bA, {}, {})).totalMatching).toBe(1);
        expect(await f.fill.confirm(f.ctx, b2bA, {}, 1)).toBe(1);
    });

    it('runs a bounded number of statements however many partners it fills', async () => {
        const statements = async (n: number): Promise<number> => {
            await f.reset();
            const territory = Number((await f.territory(`t${n}`, 'dept-1', 'b2b')).id);
            await seedCounterparties(n);
            const spy = vi.spyOn(PostgresQueryRunner.prototype, 'query');
            try {
                await f.fill.preview(f.ctx, territory, {}, { take: 20 });
                await f.fill.confirm(f.ctx, territory, {}, n);
                return spy.mock.calls.length;
            } finally {
                spy.mockRestore();
            }
        };
        const small = await statements(20);
        const large = await statements(MEMBER_BATCH_LIMIT + 200);
        expect(large - small).toBeLessThanOrEqual(12);
    }, 120_000);
});
