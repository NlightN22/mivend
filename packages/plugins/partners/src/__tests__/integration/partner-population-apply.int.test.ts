import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { CounterpartyErp } from '@mivend/plugin-counterparty';
import { dropTestSchema, scopedLockKey } from 'shared';

import { PartnerPopulationApplyService } from '../../partner-population-apply.service';
import { PartnerPopulationReaderService } from '../../partner-population-reader.service';
import { PartnerPopulationRollbackService } from '../../partner-population-rollback.service';
import { createPartnerFixture, POPULATION_GROUP, type PartnerFixture } from './partner-fixture';

// Real Postgres: apply and rollback write through the real link, numbering stub, log and locks.
let f: PartnerFixture;
let apply: PartnerPopulationApplyService;
let rollback: PartnerPopulationRollbackService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_apply');
    const reader = new PartnerPopulationReaderService(f.connection);
    apply = new PartnerPopulationApplyService(
        f.connection,
        f.numbering,
        reader,
        f.scopes,
        f.owners,
        f.links,
        f.log,
    );
    rollback = new PartnerPopulationRollbackService(f.connection, f.scopes, f.links, f.log);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "counterparty_erp" RESTART IDENTITY');
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
const erpIdOf = async (id: number): Promise<string> =>
    (await f.dataSource.query('SELECT "erpId" FROM counterparty WHERE id = $1', [id]))[0].erpId;
const head = async (child: number, parent: number): Promise<void> => {
    await f.dataSource.getRepository(CounterpartyErp).save({
        erpId: await erpIdOf(child),
        name: 'm',
        holdingErpId: await erpIdOf(parent),
    } as never);
};
// 1<-2<-3 chained under one head, 4 and 5 alone: three components.
async function seed(): Promise<number[]> {
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) ids.push(await f.counterparty(`Org ${i}`));
    await head(ids[1], ids[0]);
    await head(ids[2], ids[0]);
    return ids;
}
const partners = (): Promise<Array<Record<string, unknown>>> =>
    f.dataSource.query('SELECT * FROM partner ORDER BY id');
const openLinks = (): Promise<Array<{ counterpartyId: number; partnerId: number }>> =>
    f.dataSource.query(
        'SELECT "counterpartyId", "partnerId" FROM partner_counterparty WHERE "validTo" IS NULL ORDER BY "counterpartyId"',
    );
const logRows = (op: string): Promise<Array<Record<string, unknown>>> =>
    f.dataSource.query('SELECT * FROM partner_structure_log WHERE operation = $1 ORDER BY id', [
        op,
    ]);

describe('apply partner population', () => {
    it('writes the partners, the open links and one populate log row each', async () => {
        const ids = await seed();
        const result = await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        expect(result).toEqual({
            written: 3,
            counterpartiesLinked: 5,
            skipped: 0,
            remaining: 0,
            tooLarge: 0,
            withoutValidTaxId: 0,
        });
        expect(await partners()).toHaveLength(3);
        const links = await openLinks();
        expect(links.map(l => l.counterpartyId)).toEqual(ids);
        expect(new Set(links.slice(0, 3).map(l => l.partnerId)).size).toBe(1);
        const log = await logRows('populate');
        expect(log).toHaveLength(3);
        expect(log[0]).toMatchObject({ reason: 'population', counterpartyIds: ids.slice(0, 3) });
        expect((await partners())[0]).toMatchObject({ name: 'Org 0', reviewReason: null });
    });

    it('refuses a confirmation that differs from the preview and writes nothing', async () => {
        await seed();
        await expect(
            apply.apply(f.ctx, {
                groupErpId: POPULATION_GROUP,
                maxComponents: 10,
                confirmPartners: 2,
            }),
        ).rejects.toThrow(/changed since the preview/);
        expect(await partners()).toEqual([]);
    });

    it('refuses when there is nothing to populate', async () => {
        await expect(
            apply.apply(f.ctx, {
                groupErpId: POPULATION_GROUP,
                maxComponents: 10,
                confirmPartners: 0,
            }),
        ).rejects.toThrow(/nothing to populate/);
    });

    it('rejects a batch size out of range', async () => {
        await seed();
        await expect(
            apply.apply(f.ctx, {
                groupErpId: POPULATION_GROUP,
                maxComponents: 0,
                confirmPartners: 3,
            }),
        ).rejects.toThrow();
        await expect(
            apply.apply(f.ctx, {
                groupErpId: POPULATION_GROUP,
                maxComponents: 99999,
                confirmPartners: 3,
            }),
        ).rejects.toThrow();
    });

    it('continues after a partial run and a rerun creates nothing new', async () => {
        await seed();
        const first = await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 1,
            confirmPartners: 3,
        });
        expect(first).toMatchObject({ written: 1, remaining: 2 });
        expect((await openLinks()).length).toBe(3);
        const second = await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 2,
        });
        expect(second).toMatchObject({ written: 2, remaining: 0 });
        expect(await partners()).toHaveLength(3);
        await expect(
            apply.apply(f.ctx, {
                groupErpId: POPULATION_GROUP,
                maxComponents: 10,
                confirmPartners: 0,
            }),
        ).rejects.toThrow();
        expect(await partners()).toHaveLength(3);
    });

    it('flags only oversized components with the review reason', async () => {
        await seed();
        await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            sizeLimit: 2,
            maxComponents: 10,
            confirmPartners: 3,
        });
        const rows = await partners();
        expect(rows.map(r => r.reviewReason)).toEqual(['oversized', null, null]);
    });

    it('skips a component whose counterparty was linked meanwhile and writes the others', async () => {
        const ids = await seed();
        const holder = f.dataSource.createQueryRunner();
        await holder.connect();
        await holder.startTransaction();
        await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
            scopedLockKey(f.schema, `partner-link:${ids[2]}`),
        ]);
        const running = apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        await pause(400);
        await holder.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (999, $1, CURRENT_DATE)`,
            [ids[2]],
        );
        await holder.commitTransaction();
        await holder.release();
        expect(await running).toEqual({
            written: 2,
            counterpartiesLinked: 2,
            skipped: 1,
            remaining: 0,
            tooLarge: 0,
            withoutValidTaxId: 0,
        });
        const links = await openLinks();
        expect(links.filter(l => l.counterpartyId === ids[0])).toEqual([]);
        expect(links.filter(l => l.counterpartyId === ids[2])).toHaveLength(1);
        expect(await partners()).toHaveLength(2);
    });

    it('leaves one partner per counterparty when two applies run at once', async () => {
        const ids = await seed();
        const holder = f.dataSource.createQueryRunner();
        await holder.connect();
        await holder.startTransaction();
        await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
            scopedLockKey(f.schema, `partner-link:${ids[0]}`),
        ]);
        const a = apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        const b = apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        await pause(400);
        await holder.commitTransaction();
        await holder.release();
        const [x, y] = await Promise.all([a, b]);
        expect(x.written + y.written).toBe(3);
        expect(x.skipped + y.skipped).toBe(3);
        expect(await partners()).toHaveLength(3);
        const links = await openLinks();
        expect(links.map(l => l.counterpartyId)).toEqual(ids);
    });

    it.each([
        ['own partner scope', () => (f.state.scope = { kind: 'own', administratorId: 1 })],
        ['narrower counterparty scope', () => (f.state.counterpartyScope = { kind: 'department' })],
    ])('refuses a caller with %s', async (_label, narrow) => {
        await seed();
        narrow();
        await expect(
            apply.apply(f.ctx, {
                groupErpId: POPULATION_GROUP,
                maxComponents: 10,
                confirmPartners: 3,
            }),
        ).rejects.toBeInstanceOf(ForbiddenError);
        await expect(rollback.rollback(f.ctx, 10)).rejects.toBeInstanceOf(ForbiddenError);
        expect(await partners()).toEqual([]);
    });
});

describe('rollback partner population', () => {
    it('closes the links and inactivates the populated partners, once', async () => {
        const ids = await seed();
        await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        const result = await rollback.rollback(f.ctx, 10);
        expect(result).toEqual({
            rolledBack: 3,
            skipped: 0,
            remaining: 0,
            touched: 0,
            tooLarge: 0,
        });
        expect(await openLinks()).toEqual([]);
        expect((await partners()).map(p => p.status)).toEqual(['inactive', 'inactive', 'inactive']);
        expect(await logRows('populate-rollback')).toHaveLength(3);
        expect(await rollback.rollback(f.ctx, 10)).toMatchObject({ rolledBack: 0, remaining: 0 });
        const again = await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        expect(again.written).toBe(3);
        expect((await openLinks()).map(l => l.counterpartyId)).toEqual(ids);
    });

    it('works in batches', async () => {
        await seed();
        await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        expect(await rollback.rollback(f.ctx, 2)).toMatchObject({ rolledBack: 2, remaining: 1 });
        expect(await rollback.rollback(f.ctx, 2)).toMatchObject({ rolledBack: 1, remaining: 0 });
    });

    it('keeps a partner renamed or given a new link after the population', async () => {
        await seed();
        await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        const extra = await f.counterparty('Extra');
        const rows = await partners();
        await f.write.update(f.ctx, Number(rows[1].id), { name: 'Renamed' });
        await f.links.link(f.ctx, Number(rows[2].id), extra);
        const result = await rollback.rollback(f.ctx, 10);
        expect(result).toMatchObject({ rolledBack: 1, touched: 2, remaining: 0 });
        expect((await partners()).map(p => p.status)).toEqual(['inactive', 'active', 'active']);
    });

    it('keeps both partners of a structure move and rolls back the untouched one', async () => {
        const ids = await seed();
        await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 3,
        });
        const rows = await partners();
        await f.structure.moveCounterparty(f.ctx, ids[1], Number(rows[1].id), 'fix');
        const result = await rollback.rollback(f.ctx, 10);
        expect(result).toMatchObject({ rolledBack: 1, touched: 2, remaining: 0 });
        expect((await openLinks()).length).toBe(4);
    });
});

describe('components above the structure cap', () => {
    it('skips a 7000-member component, writes the others and a rerun is stable', async () => {
        const first = await f.counterparty('Seed');
        const big = await f.bulkCounterparties(7000, '7799999999');
        await f.counterparty('Other');
        const total = 3;
        const result = await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: total,
        });
        expect(result).toEqual({
            written: 2,
            counterpartiesLinked: 2,
            skipped: 0,
            remaining: 0,
            tooLarge: 1,
            withoutValidTaxId: 0,
        });
        expect((await openLinks()).map(l => l.counterpartyId)).not.toContain(big[0]);
        expect(first).toBeGreaterThan(0);
        const rerun = await apply.apply(f.ctx, {
            groupErpId: POPULATION_GROUP,
            maxComponents: 10,
            confirmPartners: 1,
        });
        expect(rerun).toMatchObject({ written: 0, tooLarge: 1, remaining: 0 });
        expect(await partners()).toHaveLength(2);
    }, 120_000);

    it('does not roll back a populated partner above the cap and counts it', async () => {
        await f.counterparty('Seed');
        const ids = await f.bulkCounterparties(1100, null);
        const [{ id }] = await f.dataSource.query(
            `INSERT INTO partner ("uuid", "number", "name", "status") VALUES (gen_random_uuid(), '1', 'Large', 'active') RETURNING id`,
        );
        await f.dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") SELECT $1, unnest($2::int[]), CURRENT_DATE`,
            [id, ids],
        );
        await f.dataSource.query(
            `INSERT INTO partner_structure_log ("uuid", operation, reason, "effectiveDate", "partnerIds", "counterpartyIds")
             VALUES (gen_random_uuid(), 'populate', 'population', CURRENT_DATE, ARRAY[$1::int], $2::int[])`,
            [id, ids],
        );
        const result = await rollback.rollback(f.ctx, 10);
        expect(result).toEqual({
            rolledBack: 0,
            skipped: 0,
            remaining: 0,
            touched: 0,
            tooLarge: 1,
        });
        expect(await openLinks()).toHaveLength(1100);
    }, 120_000);
});
