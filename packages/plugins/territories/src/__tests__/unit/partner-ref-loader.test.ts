import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import type { CounterpartyPartnerLookupService } from '@mivend/plugin-partners';

import { PartnerRefLoader } from '../../partner-ref.loader';

const ref = (id: number) => ({ id: String(id), number: `${id}`, name: `Partner ${id}` });

describe('partner ref loader', () => {
    it('looks a whole page up once and answers null for what is not visible', async () => {
        const visiblePartnersOf = vi.fn(async () => new Map([[1, ref(10)]]));
        const loader = new PartnerRefLoader({
            visiblePartnersOf,
        } as unknown as CounterpartyPartnerLookupService);
        const ctx = {} as RequestContext;
        const found = await Promise.all(['1', '2', '1', null].map(id => loader.load(ctx, id)));
        expect(found).toEqual([ref(10), null, ref(10), null]);
        expect(visiblePartnersOf).toHaveBeenCalledExactlyOnceWith(ctx, [1, 2]);
        await loader.load(ctx, '1');
        expect(visiblePartnersOf).toHaveBeenCalledTimes(2);
    });
});
