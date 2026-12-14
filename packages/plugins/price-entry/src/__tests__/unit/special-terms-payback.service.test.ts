import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SpecialTermsPaybackService } from '../../special-terms-payback.service';

const input = {
    counterpartyIds: ['1'],
    percent: 2,
    validFrom: new Date('2030-01-01'),
    validTo: new Date('2030-01-31'),
};
const answer = { periodFrom: new Date(), periodTo: new Date(), allProducts: true };
const context = (...rights: string[]): RequestContext =>
    ({
        userHasPermissions: (wanted: string[]) => wanted.some(right => rights.includes(right)),
    }) as unknown as RequestContext;
const full = context('ReadAnalytics', 'ReadConfidentialPriceTypes');

function setup(figure: object | null, request: object | null = {}) {
    const subject = vi.fn(async () => ({ request, answer }));
    const margin = vi.fn(async () => figure);
    const service = new SpecialTermsPaybackService({ subject } as never, { margin } as never);
    return { service, subject, margin };
}

describe('special terms payback', () => {
    it('gives the growth and the cost coverage of the margin', async () => {
        const figure = {
            revenue: '100.00',
            profit: '20.00',
            linesTotal: 5,
            linesWithCost: 4,
            linesEstimated: 1,
        };

        expect(await setup(figure).service.estimate(full, input)).toMatchObject({
            state: 'ok',
            growthPercent: '11.2',
            linesTotal: 5,
            linesWithCost: 4,
            linesEstimated: 1,
        });
    });

    it('is unavailable without a margin or without a complete customer list', async () => {
        expect(await setup(null).service.estimate(full, input)).toMatchObject({
            state: 'unavailable',
            growthPercent: null,
        });
        const { service, margin } = setup(null, null);
        expect(await service.estimate(full, input)).toMatchObject({ state: 'unavailable' });
        expect(margin).not.toHaveBeenCalled();
    });

    it('computes no payback for a markup and reads no margin', async () => {
        const { service, margin } = setup(null);

        expect(await service.estimate(full, { ...input, percent: -2 })).toMatchObject({
            state: 'unavailable',
            growthPercent: null,
        });
        expect(margin).not.toHaveBeenCalled();
    });

    it('refuses a caller who lacks either of the two rights and reads nothing', async () => {
        for (const ctx of [context('ReadAnalytics'), context('ReadConfidentialPriceTypes')]) {
            const { service, subject, margin } = setup(null);
            await expect(service.estimate(ctx, input)).rejects.toThrow();
            expect(subject).not.toHaveBeenCalled();
            expect(margin).not.toHaveBeenCalled();
        }
    });
});
