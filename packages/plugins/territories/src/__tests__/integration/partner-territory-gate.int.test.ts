import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { todayIso } from '../../date-rules';
import { Territory } from '../../entities/territory.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the cutover gate compares the parity with the conflict list, both read on the same day.
// The stored counterparty members are seeded directly: no writer of that table exists after the write switch.
let f: Fixture;
const day = todayIso();

beforeAll(async () => {
    f = await createFixture('territories_cutover_gate');
});

beforeEach(async () => {
    await f.reset();
    f.partners.scope.all = true;
    f.state.scope = { kind: 'all', administratorId: '1' };
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('cutover gate after the backfill', () => {
    it('otherTerritory equals the counterparties of the conflict list and nothing else differs', async () => {
        const terr = async (
            name: string,
            channel: string,
            type?: 'primary' | 'product',
        ): Promise<number> => Number((await f.territory(name, 'dept-1', channel, '1', type)).id);
        const [a, b, c] = [await terr('a', 'b2b'), await terr('b', 'b2b'), await terr('c', 'b2b')];
        const [d, e] = [await terr('d', 'b2c'), await terr('e', 'b2c')];
        const product = await terr('p', 'b2b', 'product');
        const cp = async (...territories: number[]): Promise<number> => {
            const id = Number((await f.counterparty(true)).id);
            for (const t of territories) {
                const territory = await f.dataSource
                    .getRepository(Territory)
                    .findOneByOrFail({ id: t });
                await f.dataSource.getRepository(TerritoryMember).save(
                    new TerritoryMember({
                        territoryId: t,
                        counterpartyId: id,
                        channelId: territory.channelId,
                        kind: territory.type,
                        validFrom: '2026-01-01',
                        validTo: null,
                    }),
                );
            }
            return id;
        };
        const partner = async (name: string, ...cps: number[]): Promise<void> => {
            const id = Number((await f.partners.partner(name)).id);
            for (const [i, counterparty] of cps.entries())
                await f.partners.link(id, counterparty, `2020-01-0${i + 1}`);
        };
        await partner('one', await cp(a), await cp(b), await cp(b));
        await partner('two', await cp(b), await cp(a), await cp(c));
        await partner('wide', await cp(a, d), await cp(b, e));
        await partner('plain', await cp(a, product), await cp(a));
        const orphan = await cp(a);

        const run = await f.partners.backfill.run(f.ctx, false);
        const moved = run.resolvedConflicts.reduce((sum, r) => sum + r.movedCounterpartyCount, 0);
        expect(run.resolvedConflictPartners).toBe(3);
        expect(run.resolvedConflicts).toHaveLength(4);
        expect(moved).toBe(6);

        const listed = await f.partners.read.conflicts(f.ctx, 100, 0);
        const fromList = listed.items.reduce(
            (sum, item) => sum + item.territories.reduce((s, t) => s + t.counterpartyCount, 0),
            0,
        );
        expect(fromList).toBe(6);

        const report = await f.partners.parity.report(f.ctx, day, 50);
        const total = (
            key:
                | 'otherTerritory'
                | 'kindDiffers'
                | 'derivedOnly'
                | 'partnerHasNoTerritory'
                | 'noPartner',
        ): number => report.channels.reduce((sum, channel) => sum + channel[key], 0);
        expect(total('otherTerritory')).toBe(fromList);
        expect(total('kindDiffers')).toBe(0);
        // Each moved counterparty has a derived twin in the chosen territory; a partner product member also reaches its other counterparties.
        expect(total('derivedOnly')).toBe(fromList + 1);
        expect(total('partnerHasNoTerritory')).toBe(0);
        expect(total('noPartner')).toBe(1);
        const lone = report.sample.filter(r => r.reason === 'no-partner');
        expect(lone.map(r => r.counterpartyId)).toEqual([String(orphan)]);
    });
});
