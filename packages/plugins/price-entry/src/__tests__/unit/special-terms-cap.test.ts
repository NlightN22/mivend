import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import { SpecialTermsCapCheck } from '../../special-terms-cap.check';
import { SpecialTermsCapService } from '../../special-terms-cap.service';

const ctx = {} as RequestContext;
const CAPS = {
    percentByLevel: { none: 5, own: 7, 'customer-signed': null },
    maxMonths: 3,
} as const;
const period = { validFrom: '2026-12-28', validTo: '2027-03-28' };
const check = new SpecialTermsCapCheck(null as never);

function service(consequence: 'block' | 'warn', caps: object = CAPS): SpecialTermsCapService {
    return new SpecialTermsCapService(
        { getActorIdentity: async () => ({ roleCodes: ['manager'], branchId: null }) } as never,
        {
            evaluate: async (_c: unknown, _t: unknown, subject: never) => ({
                findings: check.evaluate(subject).map(f => ({
                    ...f,
                    checkCode: 'manager.special-terms-cap-exceeded',
                    consequence,
                })),
            }),
        } as never,
        { caps: async () => caps } as never,
    );
}

describe('SpecialTermsCapCheck', () => {
    it('ignores the params of another check of the same stage', () => {
        expect(
            check.evaluate({
                roleCodes: [],
                branchId: null,
                params: { hasCommitmentLink: false },
            } as never),
        ).toEqual([]);
    });

    const run = (params: object): ReturnType<typeof check.evaluate> =>
        check.evaluate({
            roleCodes: [],
            branchId: null,
            params: { caps: CAPS, ...params },
        } as never);

    it('reports a percent above the cap of the level and a period above the maximum', () => {
        expect(run({ commitmentLevel: 'none', percent: 6, ...period })).toMatchObject([
            { facts: { kind: 'percent', cap: 5, level: 'none' } },
        ]);
        expect(
            run({
                commitmentLevel: 'own',
                percent: 8,
                validFrom: '2026-12-28',
                validTo: '2027-03-29',
            }),
        ).toHaveLength(2);
    });

    it('reports nothing within the caps or for the customer-signed level', () => {
        expect(run({ commitmentLevel: 'own', percent: 7, ...period })).toEqual([]);
        expect(run({ commitmentLevel: 'customer-signed', percent: 35, ...period })).toEqual([]);
    });
});

describe('SpecialTermsCapService', () => {
    it('refuses a percent above the cap with the cap in the code when the policy blocks', async () => {
        await expect(
            service('block').assertWithinCaps(ctx, {
                commitmentLevel: 'none',
                percent: 6,
                ...period,
            }),
        ).rejects.toThrow(new UserInputError('specialTerms.PERCENT_ABOVE_CAP:5'));
    });

    it('refuses a term above the maximum whatever the level', async () => {
        await expect(
            service('block').assertWithinCaps(ctx, {
                commitmentLevel: 'customer-signed',
                percent: 40,
                validFrom: '2026-12-28',
                validTo: '2027-06-01',
            }),
        ).rejects.toThrow('specialTerms.TERM_ABOVE_MAXIMUM:3');
    });

    it('lets terms through when the policy is softer than block', async () => {
        await expect(
            service('warn').assertWithinCaps(ctx, {
                commitmentLevel: 'none',
                percent: 50,
                ...period,
            }),
        ).resolves.toBeUndefined();
    });

    it('lets terms within the caps through without asking the policy', async () => {
        await expect(
            service('block').assertWithinCaps(ctx, {
                commitmentLevel: 'own',
                percent: 7,
                ...period,
            }),
        ).resolves.toBeUndefined();
    });

    it('applies no cap where the limit rows are absent', async () => {
        const open = {
            percentByLevel: { none: null, own: null, 'customer-signed': null },
            maxMonths: null,
        };
        await expect(
            service('block', open).assertWithinCaps(ctx, {
                commitmentLevel: 'none',
                percent: 90,
                ...period,
            }),
        ).resolves.toBeUndefined();
    });

    it('judges a draft by what is filled and leaves a fixed price to the filing', async () => {
        await expect(
            service('block').assertDraftWithinCaps(ctx, { commitmentLevel: 'none', percent: 9 }),
        ).rejects.toThrow('specialTerms.PERCENT_ABOVE_CAP:5');
        await expect(
            service('block').assertDraftWithinCaps(ctx, {
                benefitType: 'fixed-price',
                commitmentLevel: 'none',
                percent: 0,
            }),
        ).resolves.toBeUndefined();
        await expect(
            service('block').assertDraftWithinCaps(ctx, { percent: 50 }),
        ).resolves.toBeUndefined();
    });
});

describe('SpecialTermsCapService with steps', () => {
    it('judges a draft by its highest step', async () => {
        const steps = [
            { threshold: 100, percent: 3 },
            { threshold: 500, percent: 6 },
        ];
        const draft = {
            commitmentLevel: 'none' as const,
            ...period,
            ladder: { metric: 'weight', steps },
        };
        await expect(service('block').assertDraftWithinCaps(ctx, draft)).rejects.toThrow(
            'specialTerms.PERCENT_ABOVE_CAP:5',
        );
        await expect(
            service('block').assertDraftWithinCaps(ctx, {
                ...draft,
                ladder: { metric: 'weight', steps: steps.slice(0, 1) },
            }),
        ).resolves.toBeUndefined();
    });
});
