import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { ClientTermsReadService } from '../../client-terms-read.service';
import type { PriceExplanationService as Service } from '../../price-explanation.service';
import { PriceExplanationService } from '../../price-explanation.service';
import { VariantWinnerService } from '../../variant-winner.service';

const ctx = {} as RequestContext;
const priced = { customerPrice: 930, compareAtPrice: 1000 };

function winners(over: {
    active?: unknown;
    resolve?: () => Promise<unknown>;
    lines?: Array<{ id: number; productVariantId: number }>;
    trace?: Map<string, unknown>;
    variant?: unknown;
}): VariantWinnerService {
    const connection = {
        getRepository: () => ({ findOne: async () => ({ lines: over.lines ?? [] }) }),
    };
    return new VariantWinnerService(
        connection as never,
        { getActiveOrder: async () => over.active } as never,
        { traceFor: async () => over.trace ?? new Map() } as never,
        {
            resolve: async (_c: unknown, _v: string, _o: unknown, opts: { trace: never }) => {
                const collector = opts.trace as {
                    base: unknown;
                    add: (c: unknown) => void;
                };
                collector.base = { priceTypeCode: 'price-type-wholesale', basePrice: 1000 };
                collector.add({
                    kind: 'grant',
                    ruleId: 'rule-a',
                    ruleVersion: 'v',
                    percent: 7,
                    applicable: true,
                    reason: '',
                });
                return over.resolve ? over.resolve() : priced;
            },
        } as never,
        {
            findOne: async () => ('variant' in over ? over.variant : { enabled: true }),
        } as never,
    );
}

describe('VariantWinnerService', () => {
    it('prices a variant outside the cart from the catalog and keeps only the winner', async () => {
        expect(await winners({}).winnerFor(ctx, '5')).toEqual({
            kind: 'grant',
            ruleId: 'rule-a',
            percent: 7,
            basePrice: 1000,
            storedUnitPrice: 930,
        });
    });

    it('answers null for a variant the catalog does not show to the caller, without reading a price', async () => {
        const resolve = vi.fn();
        const hidden = winners({ variant: undefined, resolve });
        expect(await hidden.winnerFor(ctx, '5')).toBeNull();
        expect(await winners({ variant: { enabled: false } }).winnerFor(ctx, '5')).toBeNull();
        expect(resolve).not.toHaveBeenCalled();
    });

    it('answers null when the customer has no price for the variant', async () => {
        const none = winners({
            resolve: async () => ({ customerPrice: null, compareAtPrice: null }),
        });
        expect(await none.winnerFor(ctx, '5')).toBeNull();
    });

    it('takes the cart line decision when the variant is in the active order', async () => {
        const trace = new Map([
            [
                '9',
                {
                    priceTypeCode: 'p',
                    basePrice: 2000,
                    percent: 10,
                    customerPrice: 1800,
                    winner: { kind: 'ladder', ruleId: 'r', percent: 10 },
                    candidates: [],
                    truncated: false,
                },
            ],
        ]);
        const inCart = winners({
            active: { id: 1 },
            lines: [{ id: 9, productVariantId: 5 }],
            trace,
        });
        expect(await inCart.winnerFor(ctx, '5')).toMatchObject({
            kind: 'ladder',
            storedUnitPrice: 1800,
        });
    });
});

describe('PriceExplanationService.forVariant', () => {
    const terms = (id: string | null): ClientTermsReadService =>
        ({ counterpartyOf: async () => id }) as never;
    const build = (id: string | null, winnerFor = vi.fn(async () => null)): Service =>
        new PriceExplanationService({} as never, terms(id), { winnerFor } as never);

    it('answers null without a counterparty and never reads a price', async () => {
        const winnerFor = vi.fn(async () => null);
        expect(await build(null, winnerFor).forVariant(ctx, '5')).toBeNull();
        expect(winnerFor).not.toHaveBeenCalled();
    });

    it.each(['0', '-1', '1; DROP TABLE x', '2147483648', '99999999999', 'abc', ''])(
        'answers null for the id %j without reading a price',
        async id => {
            const winnerFor = vi.fn(async () => null);
            expect(await build('10', winnerFor).forVariant(ctx, id)).toBeNull();
            expect(winnerFor).not.toHaveBeenCalled();
        },
    );

    it('answers null for an unknown variant', async () => {
        expect(await build('10').forVariant(ctx, '777')).toBeNull();
    });

    it('projects a list-price winner without a source name', async () => {
        const winner = {
            kind: 'none',
            ruleId: null,
            percent: null,
            basePrice: 1000,
            storedUnitPrice: 1000,
        };
        const result = await build(
            '10',
            vi.fn(async () => winner as never),
        ).forVariant(ctx, '5');
        expect(result).toEqual({
            sourceKind: 'list',
            sourceNumber: null,
            sourceTitle: null,
            percent: null,
            benefitType: null,
            referencePrice: 1000,
            price: 1000,
        });
    });
});
