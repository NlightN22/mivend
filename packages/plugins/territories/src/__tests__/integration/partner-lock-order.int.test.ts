import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, installCounterpartyPartnerMirror, mirrorPartnerOf } from 'shared';

import { todayIso } from '../../date-rules';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { createFixture, type Fixture } from './fixture';
import { transferHelpers } from './transfer-helpers';

// Real Postgres: every writer takes the partner locks in one hash-ordered statement, so a set holding both partners
// of a merge never deadlocks with it, whichever way their ids and hashes fall.
let f: Fixture;
let from: number;
let to: number;
const ROUNDS = 6;
const { member, approve } = transferHelpers(() => f);

beforeAll(async () => {
    f = await createFixture('territories_lock_order');
    await installCounterpartyPartnerMirror(f.dataSource);
});

beforeEach(async () => {
    await f.reset();
    from = Number((await f.territory('from', 'dept-1', 'b2b', '1')).id);
    to = Number((await f.territory('to', 'dept-1', 'b2b', '2')).id);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const live = (partnerId: number): Promise<PartnerTerritoryMember[]> =>
    f.dataSource
        .getRepository(PartnerTerritoryMember)
        .find({ where: { partnerId } })
        .then(rows => rows.filter(r => r.validTo === null || r.validTo > todayIso()));

async function pair(round: number): Promise<{ source: number; target: number; cps: number[] }> {
    const cps = [Number((await f.counterparty(true)).id), Number((await f.counterparty(true)).id)];
    const [a, b] = await Promise.all(cps.map(cp => mirrorPartnerOf(f.dataSource, cp)));
    // Alternate which partner of the pair is retired, so both id orders of the merge occur.
    return round % 2 === 0 ? { source: a, target: b, cps } : { source: b, target: a, cps };
}

function noDeadlock(results: PromiseSettledResult<unknown>[]): void {
    for (const r of results) {
        if (r.status === 'rejected') expect(String(r.reason)).not.toMatch(/deadlock/i);
    }
}

async function consistent(source: number, target: number): Promise<void> {
    expect(await live(source)).toEqual([]);
    const primary = (await live(target)).filter(r => r.kind === 'primary');
    expect(primary.length).toBeLessThanOrEqual(1);
}

describe('merge racing the writers of a set holding both partners', () => {
    it.each(Array.from({ length: ROUNDS }, (_, i) => i))(
        'add, round %i, ends without a deadlock and without a member on the source',
        async round => {
            const { source, target } = await pair(round);
            const results = await Promise.allSettled([
                f.partners.merge(f.ctx, source, target),
                f.partners.members.add(f.ctx, from, [source, target]),
            ]);
            noDeadlock(results);
            await consistent(source, target);
        },
    );

    it.each(Array.from({ length: ROUNDS }, (_, i) => i))(
        'fill, round %i, ends without a deadlock and without a member on the source',
        async round => {
            const { source, target } = await pair(round);
            const results = await Promise.allSettled([
                f.partners.merge(f.ctx, source, target),
                f.fill.confirm(f.ctx, from, {}, 2),
            ]);
            noDeadlock(results);
            await consistent(source, target);
        },
    );

    it.each(Array.from({ length: ROUNDS }, (_, i) => i))(
        'transfer decision, round %i, ends without a deadlock and without a member on the source',
        async round => {
            const a = await member(from);
            const b = await member(from);
            const [pa, pb] = [
                await mirrorPartnerOf(f.dataSource, a),
                await mirrorPartnerOf(f.dataSource, b),
            ];
            const [source, target] = round % 2 === 0 ? [pa, pb] : [pb, pa];
            const draft = await f.transfers.create(f.ctx, {
                fromTerritoryId: String(from),
                toTerritoryId: String(to),
                counterpartyIds: [a, b],
                reason: 'Rebalance',
            });
            await f.transfers.submit(f.ctx, Number(draft.id));
            const results = await Promise.allSettled([
                f.partners.merge(f.ctx, source, target),
                approve(Number(draft.id)),
            ]);
            noDeadlock(results);
            await consistent(source, target);
        },
    );
});
