import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ctxQuery, dropTestSchema } from 'shared';

import { Partner } from '../../entities/partner.entity';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { assertInvariants, code, logs, mk, open, useFixture } from './partner-structure-helpers';

// Real Postgres: operations hold the invariants through locks, the exclusion constraint and the open-link index.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_merge');
    useFixture(f);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('merge partners', () => {
    it('moves every link, retires the source and resolves its id to the survivor', async () => {
        const a = await mk('A', 1);
        const b = await mk('B');
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'shared purchasing center');
        expect((await open(b.id)).length).toBe(3);
        expect((await open(a.id)).length).toBe(0);
        const retired = await f.dataSource.getRepository(Partner).findOneByOrFail({ id: a.id });
        expect(retired).toMatchObject({ retiredIntoPartnerId: b.id, status: 'inactive' });
        expect((await f.read.get(f.ctx, a.id))?.id).toBe(b.id);
        expect((await f.read.list(f.ctx, undefined)).items.map(p => p.id)).toEqual([b.id]);
        expect((await f.read.counterparties(f.ctx, a.id, undefined)).totalItems).toBe(3);
        expect((await logs())[0]).toMatchObject({ operation: 'merge', partnerIds: [a.id, b.id] });
        await assertInvariants();
    });

    it('resolves a chain of merges and answers null outside the caller scope', async () => {
        const [a, b, c] = [await mk('A'), await mk('B'), await mk('C')];
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'r');
        await f.structure.mergePartners(f.ctx, b.id, c.id, 'r');
        expect((await f.read.get(f.ctx, a.id))?.id).toBe(c.id);
        f.state.scope = { kind: 'own', administratorId: 9 };
        expect(await f.read.get(f.ctx, a.id)).toBeNull();
    });

    it('refuses itself, a retired side, a missing reason and a source outside the scope', async () => {
        const [a, b, c] = [await mk('A'), await mk('B'), await mk('C')];
        expect(await code(f.structure.mergePartners(f.ctx, a.id, a.id, 'r'))).toBe(
            'PARTNER_SAME_PARTNER',
        );
        expect(await code(f.structure.mergePartners(f.ctx, a.id, b.id, ''))).toBe(
            'PARTNER_REASON_REQUIRED',
        );
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'r');
        expect(await code(f.structure.mergePartners(f.ctx, a.id, c.id, 'r'))).toBe(
            'PARTNER_RETIRED',
        );
        expect(await code(f.structure.mergePartners(f.ctx, c.id, a.id, 'r'))).toBe(
            'PARTNER_RETIRED',
        );
        f.state.unwritableCounterparties = [c.cps[0]];
        await expect(f.structure.mergePartners(f.ctx, c.id, b.id, 'r')).rejects.toThrow();
        expect((await open(c.id)).length).toBe(1);
    });

    it('refuses to update a merged-away partner and leaves its name and status unchanged', async () => {
        const [a, b] = [await mk('A'), await mk('B')];
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'r');
        await expect(
            f.write.update(f.ctx, a.id, { name: 'Renamed', status: 'active' }),
        ).rejects.toMatchObject({ extensions: { code: 'PARTNER_RETIRED' } });
        const row = await f.dataSource.getRepository(Partner).findOneByOrFail({ id: a.id });
        expect([row.name, row.status]).toEqual(['A', 'inactive']);
    });

    it('lets the same pair merged concurrently succeed once, in either direction', async () => {
        const a = await mk('A', 1);
        const b = await mk('B', 1);
        const results = await Promise.allSettled([
            f.structure.mergePartners(f.ctx, a.id, b.id, 'r'),
            f.structure.mergePartners(f.ctx, a.id, b.id, 'r'),
            f.structure.mergePartners(f.ctx, b.id, a.id, 'r'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await logs()).toHaveLength(1);
        expect((await f.read.list(f.ctx, undefined)).totalItems).toBe(1);
        await assertInvariants();
    });

    it('does not lose a counterparty linked to the source while it merges', async () => {
        const a = await mk('A');
        const b = await mk('B');
        const extra = await f.counterparty('Late');
        await Promise.allSettled([
            f.structure.mergePartners(f.ctx, a.id, b.id, 'r'),
            f.links.link(f.ctx, a.id, extra),
        ]);
        await assertInvariants();
        const survivor = (await f.read.get(f.ctx, a.id))?.id as number;
        const linkedSomewhere = (await open(survivor)).some(r => r.counterpartyId === extra);
        const refused = (await open(a.id)).length === 0;
        expect(linkedSomewhere || refused).toBe(true);
    });
});

describe('territory membership hook', () => {
    it('calls the membership port after the links moved, inside the structure transaction', async () => {
        const calls: string[] = [];
        f.membership.register({
            merge: async (ctx, source, target) => {
                const [{ n }] = await ctxQuery<Array<{ n: number }>>(
                    f.connection,
                    ctx,
                    `SELECT count(*)::int AS n FROM partner_counterparty WHERE "partnerId" = $1 AND "validTo" IS NULL`,
                    [target],
                );
                calls.push(`merge ${source}>${target} links:${n}`);
            },
            split: async (_ctx, source, created) => void calls.push(`split ${source}>${created}`),
        });
        const [a, b] = [await mk('A', 1), await mk('B')];
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'r');
        expect(calls).toEqual([`merge ${a.id}>${b.id} links:3`]);
    });

    it('calls the membership port for a split with the created partner', async () => {
        const calls: string[] = [];
        f.membership.register({
            merge: async () => undefined,
            split: async (_ctx, source, created) => void calls.push(`${source}>${created}`),
        });
        const a = await mk('A', 1);
        const created = await f.structure.splitPartner(f.ctx, a.id, [a.cps[1]], 'New', 'r');
        expect(calls).toEqual([`${a.id}>${created.id}`]);
    });

    it('rolls the whole merge back when the membership hook refuses', async () => {
        f.membership.register({
            merge: async () => {
                throw new Error('different territories');
            },
            split: async () => undefined,
        });
        const [a, b] = [await mk('A', 1), await mk('B')];
        await expect(f.structure.mergePartners(f.ctx, a.id, b.id, 'r')).rejects.toThrow(
            /different territories/,
        );
        expect((await open(a.id)).length).toBe(2);
        expect(
            (await f.dataSource.getRepository(Partner).findOneByOrFail({ id: a.id }))
                .retiredIntoPartnerId,
        ).toBeNull();
    });
});

describe('resolve review', () => {
    it('clears the reason, stamps who and when, and logs it once', async () => {
        const a = await mk('A');
        await f.dataSource
            .getRepository(Partner)
            .update({ id: a.id }, { reviewReason: 'oversized' });
        await f.structure.resolveReview(f.ctx, a.id, 'checked by hand');
        const row = await f.dataSource.getRepository(Partner).findOneByOrFail({ id: a.id });
        expect(row).toMatchObject({ reviewReason: null, reviewedById: '1' });
        expect(row.reviewedAt).toBeInstanceOf(Date);
        expect((await logs())[0]).toMatchObject({
            operation: 'review-resolve',
            partnerIds: [a.id],
            counterpartyIds: [],
        });
        expect(await code(f.structure.resolveReview(f.ctx, a.id, 'again'))).toBe(
            'PARTNER_NOT_IN_REVIEW',
        );
        expect(await logs()).toHaveLength(1);
    });

    it('is filterable by reason on the list and the log lists newest first for a partner', async () => {
        const [a, b] = [await mk('A', 1), await mk('B')];
        await f.dataSource
            .getRepository(Partner)
            .update({ id: a.id }, { reviewReason: 'oversized' });
        const queue = await f.read.list(f.ctx, { filter: { reviewReason: { eq: 'oversized' } } });
        expect(queue.items.map(p => p.id)).toEqual([a.id]);
        expect(queue.items[0].reviewReason).toBe('oversized');
        await f.structure.moveCounterparty(f.ctx, a.cps[1], b.id, 'first');
        await f.structure.resolveReview(f.ctx, a.id, 'second');
        const list = await f.log.list(f.ctx, a.id, {});
        expect(list.items.map(i => i.reason)).toEqual(['second', 'first']);
        expect((await f.log.list(f.ctx, b.id, {})).totalItems).toBe(1);
    });
});
