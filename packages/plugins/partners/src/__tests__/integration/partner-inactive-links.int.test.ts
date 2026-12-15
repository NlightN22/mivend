import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { dropTestSchema } from 'shared';

import { Partner } from '../../entities/partner.entity';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerStructureLog } from '../../entities/partner-structure-log.entity';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { mk, open, useFixture } from './partner-structure-helpers';

// Real Postgres: the rule is a dated link closure under the partner and link locks, journaled once.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_inactive_links');
    useFixture(f);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const aged = async (counterpartyId: number): Promise<void> => {
    await f.dataSource
        .getRepository(PartnerCounterparty)
        .update({ counterpartyId }, { validFrom: '2020-01-01' });
};
const deactivate = (id: number): Promise<unknown> =>
    f.dataSource.query(`UPDATE counterparty SET "isActive" = false WHERE id = $1`, [id]);
const links = (counterpartyId: number): Promise<PartnerCounterparty[]> =>
    f.dataSource.getRepository(PartnerCounterparty).find({ where: { counterpartyId } });
const closures = (): Promise<PartnerStructureLog[]> =>
    f.dataSource.getRepository(PartnerStructureLog).find({
        where: { operation: 'close-inactive' },
        order: { id: 'ASC' },
    });

describe('closing the link of an inactive counterparty', () => {
    it('ends the dated link today, keeps the past period and journals it', async () => {
        const p = await mk('A', 1);
        await aged(p.cps[1]);
        await deactivate(p.cps[1]);
        expect(
            await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[1], 'counterparty-inactive'),
        ).toBe(true);
        const rows = await links(p.cps[1]);
        expect(rows).toHaveLength(1);
        expect(rows[0].validFrom).toBe('2020-01-01');
        expect(rows[0].validTo).not.toBeNull();
        expect(await closures()).toMatchObject([
            { partnerIds: [p.id], counterpartyIds: [p.cps[1]], reason: 'counterparty-inactive' },
        ]);
    });

    it('is a no-op the second time and for an active counterparty', async () => {
        const p = await mk('A', 1);
        await aged(p.cps[1]);
        expect(await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[1], 'r')).toBe(false);
        await deactivate(p.cps[1]);
        expect(await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[1], 'r')).toBe(true);
        expect(await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[1], 'r')).toBe(false);
        expect(await closures()).toHaveLength(1);
    });

    it('keeps the active counterparty of the partner open', async () => {
        const p = await mk('A', 1);
        await aged(p.cps[0]);
        await aged(p.cps[1]);
        await deactivate(p.cps[1]);
        await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[1], 'r');
        expect((await open(p.id)).map(r => r.counterpartyId)).toEqual([p.cps[0]]);
    });

    it('leaves a partner with no open counterparty in place, with its figures untouched', async () => {
        const p = await mk('A');
        await aged(p.cps[0]);
        await f.dataSource
            .getRepository(Partner)
            .update(p.id, { creditLimitAmount: '1000', creditTermDays: 30 } as never);
        await deactivate(p.cps[0]);
        await f.inactiveLinks.closeIfInactive(f.ctx, p.cps[0], 'r');
        expect(await open(p.id)).toHaveLength(0);
        const partner = await f.dataSource.getRepository(Partner).findOneByOrFail({ id: p.id });
        expect(partner).toMatchObject({ creditTermDays: 30, retiredIntoPartnerId: null });
        expect(String(partner.creditLimitAmount)).toContain('1000');
    });

    it('runs from the stream hook and does not relink on reactivation', async () => {
        const p = await mk('A', 1);
        await aged(p.cps[1]);
        f.deactivation.register((ctx, id) =>
            f.inactiveLinks.closeIfInactive(ctx, id, 'counterparty-inactive').then(() => undefined),
        );
        await deactivate(p.cps[1]);
        await f.deactivation.deactivated(f.ctx, p.cps[1]);
        expect((await open(p.id)).map(r => r.counterpartyId)).toEqual([p.cps[0]]);
        await f.dataSource.query(`UPDATE counterparty SET "isActive" = true WHERE id = $1`, [
            p.cps[1],
        ]);
        expect((await links(p.cps[1])).filter(r => r.validTo === null)).toHaveLength(0);
    });

    it('concurrent closures of one counterparty write one closure and one log row', async () => {
        const p = await mk('A', 1);
        await aged(p.cps[1]);
        await deactivate(p.cps[1]);
        const results = await Promise.all(
            Array.from({ length: 5 }, () => f.inactiveLinks.closeIfInactive(f.ctx, p.cps[1], 'r')),
        );
        expect(results.filter(Boolean)).toHaveLength(1);
        expect(await closures()).toHaveLength(1);
    });
});

describe('sweep of already inactive counterparties', () => {
    const setup = async (): Promise<{
        a: Awaited<ReturnType<typeof mk>>;
        b: Awaited<ReturnType<typeof mk>>;
    }> => {
        const a = await mk('A', 1);
        const b = await mk('B');
        for (const id of [...a.cps, ...b.cps]) await aged(id);
        await deactivate(a.cps[1]);
        await deactivate(b.cps[0]);
        return { a, b };
    };

    it('a dry run lists and writes nothing; the write closes; the second run changes nothing', async () => {
        const { a, b } = await setup();
        const dry = await f.inactiveSweep.run(f.ctx, { dryRun: true });
        expect(dry).toMatchObject({
            scanned: 2,
            closed: 0,
            partners: 2,
            partnersWithoutActiveCounterparty: 1,
            hasMore: false,
        });
        expect(dry.sample.map(s => s.counterpartyId).sort()).toEqual([a.cps[1], b.cps[0]].sort());
        expect(await closures()).toHaveLength(0);

        const real = await f.inactiveSweep.run(f.ctx, { dryRun: false });
        expect(real).toMatchObject({ scanned: 2, closed: 2, changedMeanwhile: 0 });
        expect((await closures()).map(l => l.reason)).toEqual([
            'counterparty-inactive-sweep',
            'counterparty-inactive-sweep',
        ]);
        expect((await open(a.id)).map(r => r.counterpartyId)).toEqual([a.cps[0]]);

        const again = await f.inactiveSweep.run(f.ctx, { dryRun: false });
        expect(again).toMatchObject({ scanned: 0, closed: 0 });
        expect(await closures()).toHaveLength(2);
    });

    it('is bounded: small batches report hasMore and a cursor to continue from', async () => {
        await setup();
        const first = await f.inactiveSweep.run(f.ctx, { dryRun: false }, 1, 1);
        expect(first).toMatchObject({ scanned: 1, closed: 1, hasMore: true });
        const rest = await f.inactiveSweep.run(
            f.ctx,
            { dryRun: false, afterCounterpartyId: first.nextAfterCounterpartyId ?? 0 },
            1,
            5,
        );
        expect(rest).toMatchObject({ scanned: 1, closed: 1, hasMore: false });
    });

    it('needs the whole-company scope', async () => {
        f.state.scope = { kind: 'own', administratorId: 1 };
        await expect(f.inactiveSweep.run(f.ctx, { dryRun: true })).rejects.toBeInstanceOf(
            ForbiddenError,
        );
    });
});

describe('the order picker', () => {
    it('offers only active counterparties when asked, every linked one otherwise', async () => {
        const p = await mk('A', 1);
        await deactivate(p.cps[1]);
        const all = await f.read.counterparties(f.ctx, p.id, {});
        const active = await f.read.counterparties(f.ctx, p.id, { activeOnly: true });
        expect(all.items.map(i => i.counterpartyId).sort()).toEqual([...p.cps].sort());
        expect(active.items.map(i => i.counterpartyId)).toEqual([p.cps[0]]);
        expect(active.totalItems).toBe(1);
    });
});
