import { describe, expect, it } from 'vitest';
import { QueryTooLargeError } from 'shared';

import { TopPartnersService } from '../../top-partners/top-partners.service';

const input = { from: new Date('2026-02-01T00:00:00Z'), to: new Date('2027-02-01T00:00:00Z') };

describe('TopPartnersService', () => {
    it('answers TOO_LARGE, never a cut list, when a read is over its ceiling', async () => {
        const service = new TopPartnersService(
            {} as never,
            {
                baseQuery: async () => {
                    throw new QueryTooLargeError(10_000);
                },
            } as never,
            { resolve: async () => ({ all: true, administratorIds: [] }) } as never,
            { query: async () => ({}) } as never,
        );
        const card = await service.query({} as never, input);
        expect(card).toMatchObject({ state: 'TOO_LARGE', currencies: [] });
    });

    it('lets any other failure through', async () => {
        const service = new TopPartnersService(
            {} as never,
            {} as never,
            {
                resolve: async () => {
                    throw new Error('boom');
                },
            } as never,
            {} as never,
        );
        await expect(service.query({} as never, input)).rejects.toThrow('boom');
    });
});
