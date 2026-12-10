import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { mk, useFixture } from './partner-structure-helpers';

// Real Postgres: log rows name their partners, inside the reader's partner scope only.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_log');
    useFixture(f);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('structure log partner names', () => {
    it('returns number and name per partner id, retired ones included', async () => {
        const [a, b] = [await mk('Alpha'), await mk('Beta')];
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'r');
        const { items } = await f.log.list(f.ctx, b.id, {});
        expect(items[0].partners.map(p => p.id)).toEqual([a.id, b.id]);
        expect(items[0].partners.map(p => p.name)).toEqual(['Alpha', 'Beta']);
        expect(items[0].partners.every(p => /^\d+$/.test(p.number ?? ''))).toBe(true);
    });

    it('shows only the id of a partner the reader cannot see', async () => {
        const [a, b] = [await mk('Alpha'), await mk('Beta')];
        await f.structure.mergePartners(f.ctx, a.id, b.id, 'r');
        f.state.scope = { kind: 'own', administratorId: 9 };
        const { items } = await f.log.list(f.ctx, b.id, {});
        expect(items[0].partners).toEqual([
            { id: a.id, number: null, name: null },
            { id: b.id, number: null, name: null },
        ]);
    });
});
