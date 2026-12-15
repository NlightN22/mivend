import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SpecialTermsEconomicsService } from '../../special-terms-economics.service';

const ctx = { userHasPermissions: () => true } as unknown as RequestContext;
const input = {
    counterpartyIds: ['1', '2'],
    percent: 10,
    validFrom: new Date('2030-01-01'),
    validTo: new Date('2030-01-31'),
    facetCode: 'colour',
    facetValueCode: 'red',
};

function setup(
    options: {
        visible?: number;
        erpIds?: Array<string | null>;
        figures?: Array<{ currency: string; amount: string }> | null;
    } = {},
) {
    const qb = { where: () => qb, andWhere: () => qb, getCount: async () => options.visible ?? 2 };
    const found = (options.erpIds ?? ['e1', 'e2']).map((erpId, id) => ({ id, erpId }));
    const connection = {
        getRepository: () => ({ createQueryBuilder: () => qb, find: async () => found }),
    };
    const turnover = vi.fn(async () =>
        options.figures === undefined ? [{ currency: 'RUB', amount: '250.00' }] : options.figures,
    );
    const service = new SpecialTermsEconomicsService(
        connection as never,
        { resolveCounterpartyScope: async () => ({ kind: 'all' }) } as never,
        { turnover } as never,
    );
    return { service, turnover };
}

describe('special terms economics', () => {
    it('gives turnover and the cost of the percent per currency and says it counts all products', async () => {
        const { service } = setup();

        expect(await service.estimate(ctx, input)).toMatchObject({
            available: true,
            allProducts: true,
            lines: [{ currency: 'RUB', turnover: '250.00', cost: '25.00' }],
        });
    });

    it('is unavailable without a figure or without an ERP id of a counterparty', async () => {
        expect(await setup({ figures: null }).service.estimate(ctx, input)).toMatchObject({
            available: false,
            lines: [],
        });
        const { service, turnover } = setup({ erpIds: ['e1', null] });
        expect(await service.estimate(ctx, input)).toMatchObject({ available: false });
        expect(turnover).not.toHaveBeenCalled();
    });

    it('asks nothing about a counterparty the caller cannot see', async () => {
        const { service, turnover } = setup({ visible: 1 });

        await expect(service.estimate(ctx, input)).rejects.toThrow(/not visible/);
        expect(turnover).not.toHaveBeenCalled();
    });
});
