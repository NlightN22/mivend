import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { creditKit } from './credit-init-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: active contracts are counted per counterparty and per partner, visible counterparties only.
let f: PartnerFixture;
const { contract, bare } = creditKit(() => f);

beforeAll(async () => {
    f = await createPartnerFixture('partners_contract_count');
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function setup(): Promise<{ partnerId: number; a: number; b: number }> {
    const first = await bare('Alpha');
    const b = await f.counterparty('Beta');
    await f.links.link(f.ctx, first.partnerId, b);
    await contract(first.counterpartyId);
    await contract(first.counterpartyId);
    await contract(first.counterpartyId, { isActive: false });
    await contract(b);
    return { partnerId: first.partnerId, a: first.counterpartyId, b };
}

describe('contract counts of the partner counterparties', () => {
    it('counts active contracts per counterparty and for the partner', async () => {
        const { partnerId, a, b } = await setup();
        const list = await f.read.counterparties(f.ctx, partnerId, {});
        const byId = new Map(list.items.map(i => [Number(i.counterpartyId), i.contractCount]));
        expect(byId.get(a)).toBe(2);
        expect(byId.get(b)).toBe(1);
        expect(list.contractCount).toBe(3);
    });

    it('a counterparty without contracts counts zero', async () => {
        const { partnerId } = await setup();
        const empty = await f.counterparty('Gamma');
        await f.links.link(f.ctx, partnerId, empty);
        const list = await f.read.counterparties(f.ctx, partnerId, {});
        expect(list.items.find(i => Number(i.counterpartyId) === empty)?.contractCount).toBe(0);
    });

    it('does not count the contracts of a counterparty the caller cannot see', async () => {
        const { partnerId, a, b } = await setup();
        f.state.hiddenCounterparties = [b];
        const list = await f.read.counterparties(f.ctx, partnerId, {});
        expect(list.items.map(i => Number(i.counterpartyId))).toEqual([a]);
        expect(list.items[0].contractCount).toBe(2);
        expect(list.contractCount).toBe(2);
    });

    it('still reports the partner total when no page is asked for', async () => {
        const { partnerId } = await setup();
        const list = await f.read.counterparties(f.ctx, partnerId, { take: 0 });
        expect(list.items).toEqual([]);
        expect(list.contractCount).toBe(3);
    });
});
