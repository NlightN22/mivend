import { describe, expect, it } from 'vitest';

import { capProblems, latestEndOf } from '../../special-terms-caps';
import type { SpecialTermsCaps } from '../../special-terms-caps';

const caps: SpecialTermsCaps = {
    percentByLevel: { none: 5, own: 7, 'customer-signed': null },
    maxMonths: 3,
};
const period = { validFrom: '2026-12-28', validTo: '2027-03-28' };

describe('capProblems', () => {
    it('accepts a percent at the cap of its level and refuses one above it', () => {
        expect(capProblems({ commitmentLevel: 'none', percent: 5, ...period }, caps)).toEqual([]);
        expect(capProblems({ commitmentLevel: 'none', percent: 5.01, ...period }, caps)).toEqual([
            { kind: 'percent', cap: 5, value: 5.01 },
        ]);
        expect(capProblems({ commitmentLevel: 'own', percent: 7, ...period }, caps)).toEqual([]);
        expect(capProblems({ commitmentLevel: 'own', percent: 8, ...period }, caps)).toHaveLength(
            1,
        );
    });

    it('puts no size cap on the customer-signed level', () => {
        expect(
            capProblems({ commitmentLevel: 'customer-signed', percent: 40, ...period }, caps),
        ).toEqual([]);
    });

    it('does not judge a percent without a level, a missing percent or a markup', () => {
        expect(capProblems({ percent: 50, ...period }, caps)).toEqual([]);
        expect(capProblems({ commitmentLevel: 'none', percent: null, ...period }, caps)).toEqual(
            [],
        );
        expect(capProblems({ commitmentLevel: 'none', percent: -10, ...period }, caps)).toEqual([]);
    });

    it('refuses a period longer than the maximum, whatever the level', () => {
        const long = { validFrom: '2026-12-28', validTo: '2027-03-29' };
        const expected = [{ kind: 'duration', cap: 3, value: null }];
        expect(
            capProblems({ commitmentLevel: 'customer-signed', percent: 10, ...long }, caps),
        ).toEqual(expected);
        expect(capProblems({ percent: 1, ...long }, caps)).toEqual(expected);
    });

    it('asks nothing of a period that is not filled in completely', () => {
        expect(capProblems({ commitmentLevel: 'own', validFrom: '2026-12-28' }, caps)).toEqual([]);
    });

    it('has no cap when the row is absent', () => {
        const open: SpecialTermsCaps = {
            percentByLevel: { none: null, own: null, 'customer-signed': null },
            maxMonths: null,
        };
        expect(
            capProblems(
                {
                    commitmentLevel: 'none',
                    percent: 90,
                    validFrom: '2026-01-01',
                    validTo: '2030-01-01',
                },
                open,
            ),
        ).toEqual([]);
    });
});

describe('latestEndOf', () => {
    it('clamps the day to the length of the month', () => {
        expect(latestEndOf(new Date('2026-11-30'), 3).toISOString().slice(0, 10)).toBe(
            '2027-02-28',
        );
        expect(latestEndOf(new Date('2026-10-31'), 4).toISOString().slice(0, 10)).toBe(
            '2027-02-28',
        );
        expect(latestEndOf(new Date('2026-12-28'), 3).toISOString().slice(0, 10)).toBe(
            '2027-03-28',
        );
    });
});
