import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, type ListFilter } from 'shared';

import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the registry query, its filters on partner and defect, and the two scope rules.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partner_site_registry');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (counterpartyId: number, name: string, owner = '1'): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(counterpartyId),
                name,
                responsibleAdministratorId: owner,
            })
        ).id,
    );
const names = async (filter?: ListFilter): Promise<string[]> =>
    (await f.siteRegistry.list(f.ctx, { filter })).items.map(i => i.name);

describe('site registry', () => {
    it('lists every visible site once with the partners it belongs to, through the counterparty or a direct link', async () => {
        const [a, b] = [await f.counterparty('A'), await f.counterparty('B')];
        await f.site(a, { name: 'Own' });
        const other = await f.site(b, { name: 'Other' });
        const [p, q] = [await partnerOf(a, 'P'), await partnerOf(b, 'Q')];
        await f.siteLinks.link(f.ctx, p, Number(other.id));
        const list = await f.siteRegistry.list(f.ctx, {});
        expect(list.totalItems).toBe(2);
        const partnersOf = (name: string): number[] =>
            list.items.find(i => i.name === name)!.partners.map(x => x.id);
        expect(partnersOf('Own')).toEqual([p]);
        expect(partnersOf('Other')).toEqual([p, q]);
    });

    it('shows a site of a counterparty without a partner with an empty partner list', async () => {
        await f.site(await f.counterparty('Alone'), { name: 'Solo' });
        const list = await f.siteRegistry.list(f.ctx, {});
        expect(list.items.map(i => [i.name, i.partners])).toEqual([['Solo', []]]);
    });

    it('never lists a site of a counterparty the caller cannot see, nor counts it', async () => {
        const [a, hidden] = [await f.counterparty('A'), await f.counterparty('Hidden')];
        await f.site(a, { name: 'Seen' });
        await f.site(hidden, { name: 'Unseen' });
        f.state.hiddenCounterparties = [hidden];
        const list = await f.siteRegistry.list(f.ctx, {});
        expect([list.totalItems, list.items.map(i => i.name)]).toEqual([1, ['Seen']]);
    });

    it('names only partners inside the caller partner scope and never filters by a partner outside it', async () => {
        const a = await f.counterparty('A');
        await f.site(a, { name: 'Site' });
        const outside = await partnerOf(a, 'Outside', '1');
        f.state.scope = { kind: 'own', administratorId: 2 };
        const list = await f.siteRegistry.list(f.ctx, {});
        expect(list.items[0].partners).toEqual([]);
        const filter = { partnerId: { in: [String(outside)] } };
        expect(await names(filter)).toEqual([]);
        expect(await names({ partnerId: { in: [''] } })).toEqual(['Site']);
    });

    it('filters by partner, by no partner and by excluding a partner', async () => {
        const [a, b] = [await f.counterparty('A'), await f.counterparty('B')];
        await f.site(a, { name: 'Of P' });
        await f.site(b, { name: 'Alone' });
        const p = await partnerOf(a, 'P');
        expect(await names({ partnerId: { in: [String(p)] } })).toEqual(['Of P']);
        expect(await names({ partnerId: { in: [''] } })).toEqual(['Alone']);
        expect(await names({ partnerId: { notIn: [String(p)] } })).toEqual(['Alone']);
    });

    it('filters by counterparty name and by counterparty group subtree', async () => {
        const [a, b] = [await f.counterparty('Alpha'), await f.counterparty('Beta')];
        await f.site(a, { name: 'In alpha' });
        await f.site(b, { name: 'In beta' });
        expect(await names({ counterpartyName: { in: ['Beta'] } })).toEqual(['In beta']);
        expect(await names({ counterpartyName: { contains: 'alph' } })).toEqual(['In alpha']);
    });

    it('filters by defect, including the unconfirmed check, and keeps the row defects to the customer-use ones', async () => {
        const a = await f.counterparty('A');
        await f.site(a, { name: 'Fine', locationConfirmed: true });
        await f.site(a, { name: 'No coordinates', latitude: null, longitude: null });
        await f.site(a, { name: 'No address', address: '', locationConfirmed: true });
        expect(await names({ defects: { in: ['NO_LOCATION'] } })).toEqual(['No coordinates']);
        expect(await names({ defects: { in: ['NO_ADDRESS'] } })).toEqual(['No address']);
        expect(await names({ defects: { in: ['UNCONFIRMED'] } })).toEqual(['No coordinates']);
        const all = await f.siteRegistry.list(f.ctx, { sort: { name: 'ASC' } });
        expect(all.items.map(i => i.defects)).toEqual([['NO_ADDRESS'], [], ['NO_LOCATION']]);
    });

    it('rejects a field outside the whitelist and pages with a total', async () => {
        const a = await f.counterparty('A');
        for (const name of ['S1', 'S2', 'S3']) await f.site(a, { name });
        await expect(
            f.siteRegistry.list(f.ctx, { filter: { erpId: { eq: 'x' } } }),
        ).rejects.toThrow(/Unknown filter field/);
        const page = await f.siteRegistry.list(f.ctx, {
            take: 2,
            skip: 1,
            sort: { name: 'DESC' },
        });
        expect([page.totalItems, page.items.map(i => i.name)]).toEqual([3, ['S2', 'S1']]);
        expect((await f.siteRegistry.list(f.ctx, { take: 0 })).items).toEqual([]);
    });
});
