import { describe, expect, it } from 'vitest';

import type { DiscountGrantInput } from '../../discount-grant.types';
import {
    topStepPercent,
    validateDraft,
    validateSpecialTerms,
    withTopStepPercent,
} from '../../special-terms-validation';

const NOW = new Date('2026-12-12T10:00:00Z');
const OPEN = { requireOpenPeriod: true, requireCommitment: false, requireLevel: false };
const STORED = { requireOpenPeriod: false, requireCommitment: false, requireLevel: false };
const STRICT = { requireOpenPeriod: true, requireCommitment: true, requireLevel: false };
const LEVELLED = { requireOpenPeriod: true, requireCommitment: false, requireLevel: true };

function input(over: Partial<DiscountGrantInput> = {}): DiscountGrantInput {
    return {
        priceTypeCode: 'price-type-wholesale',
        percent: 5,
        validFrom: '2026-12-01T00:00:00Z',
        validTo: '2027-03-01T00:00:00Z',
        justification: 'volume agreement',
        ...over,
    };
}

describe('validateSpecialTerms', () => {
    it('accepts a plain grant as it is filed today', () => {
        expect(() => validateSpecialTerms(input(), OPEN, NOW)).not.toThrow();
    });

    it.each([0, -1, 100.5, Number.NaN])('rejects the percent %s', percent => {
        expect(() => validateSpecialTerms(input({ percent }), OPEN, NOW)).toThrow(/percent/);
    });

    it('rejects a period that ends before it starts', () => {
        expect(() =>
            validateSpecialTerms(input({ validTo: '2026-11-01T00:00:00Z' }), STORED, NOW),
        ).toThrow(/ends before/);
    });

    it('rejects an unparsable date', () => {
        expect(() => validateSpecialTerms(input({ validTo: 'soon' }), OPEN, NOW)).toThrow(
            /start and an end/,
        );
    });

    it('rejects a filed period that has ended but allows it for the stored seed', () => {
        const past = input({ validFrom: '2026-01-01T00:00:00Z', validTo: '2026-06-01T00:00:00Z' });
        expect(() => validateSpecialTerms(past, OPEN, NOW)).toThrow(/already ended/);
        expect(() => validateSpecialTerms(past, STORED, NOW)).not.toThrow();
    });

    it('accepts a period that ended earlier today', () => {
        const ending = input({ validTo: '2026-12-12T08:00:00Z' });
        expect(() => validateSpecialTerms(ending, OPEN, NOW)).not.toThrow();
    });

    it('requires a justification', () => {
        expect(() => validateSpecialTerms(input({ justification: '  ' }), OPEN, NOW)).toThrow(
            /justification/,
        );
    });

    it('bounds the title and the exception reason', () => {
        expect(() => validateSpecialTerms(input({ title: 'x'.repeat(201) }), OPEN, NOW)).toThrow(
            /title/,
        );
        expect(() =>
            validateSpecialTerms(input({ commitmentExceptionReason: 'x'.repeat(501) }), OPEN, NOW),
        ).toThrow(/exception reason/);
    });

    it('treats a commitment link and an exception reason as exclusive', () => {
        expect(() =>
            validateSpecialTerms(
                input({ contractCommitmentId: '7', commitmentExceptionReason: 'one-off' }),
                OPEN,
                NOW,
            ),
        ).toThrow(/exclude each other/);
    });

    it('needs a link or a reason only when the policy requires a commitment', () => {
        expect(() => validateSpecialTerms(input(), OPEN, NOW)).not.toThrow();
        expect(() => validateSpecialTerms(input(), STRICT, NOW)).toThrow(/commitment link/);
        expect(() =>
            validateSpecialTerms(input({ contractCommitmentId: '7' }), STRICT, NOW),
        ).not.toThrow();
        expect(() =>
            validateSpecialTerms(input({ commitmentExceptionReason: 'one-off' }), STRICT, NOW),
        ).not.toThrow();
    });

    describe('the commitment level', () => {
        it('is required for special terms and unknown values are refused', () => {
            expect(() => validateSpecialTerms(input(), LEVELLED, NOW)).toThrow(
                'specialTerms.COMMITMENT_LEVEL_REQUIRED',
            );
            expect(() =>
                validateSpecialTerms(input({ commitmentLevel: 'gold' as never }), LEVELLED, NOW),
            ).toThrow(/Unknown commitment level/);
        });

        it('is not asked of a document that is not special terms', () => {
            expect(() => validateSpecialTerms(input(), OPEN, NOW)).not.toThrow();
        });

        it('none carries no commitment link, own takes a link or a reason', () => {
            const none = { commitmentLevel: 'none' as const };
            expect(() => validateSpecialTerms(input(none), LEVELLED, NOW)).not.toThrow();
            expect(() =>
                validateSpecialTerms(input({ ...none, contractCommitmentId: '7' }), LEVELLED, NOW),
            ).toThrow('specialTerms.COMMITMENT_LEVEL_NONE_WITH_LINK');
            const own = { commitmentLevel: 'own' as const };
            expect(() => validateSpecialTerms(input(own), LEVELLED, NOW)).not.toThrow();
            expect(() =>
                validateSpecialTerms(
                    input({ ...own, commitmentExceptionReason: 'not signed yet' }),
                    LEVELLED,
                    NOW,
                ),
            ).not.toThrow();
        });

        it('customer-signed needs the commitment link and no exception reason', () => {
            const signed = { commitmentLevel: 'customer-signed' as const };
            expect(() => validateSpecialTerms(input(signed), LEVELLED, NOW)).toThrow(
                'specialTerms.COMMITMENT_LEVEL_SIGNED_NEEDS_LINK',
            );
            expect(() =>
                validateSpecialTerms(
                    input({ ...signed, contractCommitmentId: '7' }),
                    LEVELLED,
                    NOW,
                ),
            ).not.toThrow();
        });
    });
});

const LADDER = {
    metric: 'weight',
    steps: [
        { threshold: 100, percent: 3 },
        { threshold: 500, percent: 7 },
    ],
};

describe('special terms with threshold steps', () => {
    it('takes the top step as the percent, treating a form zero as no percent', () => {
        for (const percent of [undefined, 0]) {
            const resolved = withTopStepPercent(
                input({ percent: percent as never, ladder: LADDER }),
            );
            expect(resolved).toMatchObject({ percent: 7, ladder: LADDER });
            expect(() => validateSpecialTerms(resolved, OPEN, NOW)).not.toThrow();
        }
    });

    it('leaves terms without steps untouched', () => {
        const plain = input();
        expect(withTopStepPercent(plain)).toBe(plain);
    });

    it('tolerates a percent that is a copy of the top step, as a marketing mechanic sends it', () => {
        expect(withTopStepPercent(input({ percent: 7, ladder: LADDER }))).toMatchObject({
            percent: 7,
        });
    });

    it('refuses steps together with another flat percent', () => {
        expect(() => withTopStepPercent(input({ percent: 5, ladder: LADDER }))).toThrow(/not both/);
    });

    it.each(['fixed-price', 'final-discount', 'markup'] as const)(
        'refuses steps for %s',
        benefitType => {
            expect(() =>
                withTopStepPercent(input({ benefitType, percent: 0, ladder: LADDER })),
            ).toThrow(/Only a discount/);
        },
    );

    it.each([
        [
            'steps that do not rise',
            [
                { threshold: 100, percent: 5 },
                { threshold: 200, percent: 5 },
            ],
            'PERCENT',
        ],
        [
            'thresholds that do not rise',
            [
                { threshold: 100, percent: 3 },
                { threshold: 100, percent: 5 },
            ],
            'THRESHOLD',
        ],
        ['a percent above 100', [{ threshold: 100, percent: 101 }], 'PERCENT'],
        ['no steps', [], 'STEP_COUNT'],
    ])('names the issue of %s', (_name, steps, issue) => {
        expect(() =>
            withTopStepPercent(input({ percent: 0, ladder: { metric: 'weight', steps } })),
        ).toThrow(`ladder.INVALID ${issue}`);
    });

    it('reads the highest step of a draft scale, and none while it is empty', () => {
        expect(topStepPercent(LADDER as never)).toBe(7);
        expect(topStepPercent({ metric: 'weight', steps: [] })).toBeNull();
        expect(topStepPercent(null)).toBeNull();
    });

    it('lets a draft keep unfinished steps but refuses what could never be sent', () => {
        expect(() =>
            validateDraft({ ladder: { metric: 'weight', steps: [{ threshold: 0, percent: 0 }] } }),
        ).not.toThrow();
        expect(() => validateDraft({ percent: 5, ladder: LADDER })).toThrow(/not both/);
        expect(() => validateDraft({ benefitType: 'fixed-price', ladder: LADDER })).toThrow(
            /Only a discount/,
        );
        expect(() => validateDraft({ ladder: { metric: 'volume', steps: [] } })).toThrow(/METRIC/);
    });
});

describe('funding shares', () => {
    it('accepts none, one share and two that make the whole', () => {
        expect(() => validateSpecialTerms(input(), OPEN, NOW)).not.toThrow();
        expect(() =>
            validateSpecialTerms(input({ fundingOwnPercent: 40 }), OPEN, NOW),
        ).not.toThrow();
        const whole = input({ fundingOwnPercent: 40, fundingSupplierPercent: 60 });
        expect(() => validateSpecialTerms(whole, OPEN, NOW)).not.toThrow();
        expect(() => validateDraft(whole)).not.toThrow();
    });

    it.each([
        { fundingOwnPercent: -1 },
        { fundingSupplierPercent: 100.5 },
        { fundingOwnPercent: 33.333 },
        { fundingOwnPercent: 40, fundingSupplierPercent: 50 },
    ])('refuses %j on a filing and on a draft', shares => {
        expect(() => validateSpecialTerms(input(shares), OPEN, NOW)).toThrow(
            'specialTerms.FUNDING_INVALID',
        );
        expect(() => validateDraft(shares)).toThrow('specialTerms.FUNDING_INVALID');
    });
});
