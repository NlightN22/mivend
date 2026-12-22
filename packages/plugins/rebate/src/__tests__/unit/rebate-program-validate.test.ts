import { describe, expect, it } from 'vitest';

import {
    canMoveProgram,
    validateJoin,
    validateProgram,
    type RebateProgramDraft,
    goalKindIssues,
} from '../../rebate-program-validate';

const rules = {
    metrics: ['turnover'],
    intervals: ['quarter', 'year'],
    goalKinds: ['threshold'],
    budgetPolicies: ['stop', 'forecast-only'],
    maxRatePercent: 10,
};
const draft = (patch: Partial<RebateProgramDraft> = {}): RebateProgramDraft => ({
    templateUuid: 't',
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [{ threshold: 100, ratePercent: 2 }],
    limitPerParticipant: null,
    limitProgram: null,
    goalKind: 'threshold',
    goalAmount: null,
    basePeriodFrom: null,
    basePeriodTo: null,
    zeroBaseAllowed: false,
    budgetPolicy: 'stop',
    ...patch,
});

describe('validateProgram', () => {
    it('judges the growth metric by its comparison terms', () => {
        const growing = { ...rules, metrics: ['growth'] };
        const base = { metric: 'growth', scale: [{ threshold: 10, ratePercent: 2 }] };
        const terms = { basePeriod: 'year-before', minimumBase: null };
        expect(validateProgram(draft({ ...base, growth: terms }), growing)).toEqual([]);
        expect(validateProgram(draft(base), growing)).toContain('GROWTH_TERMS_MISSING');
        expect(
            validateProgram(draft({ ...base, growth: { ...terms, basePeriod: 'x' } }), growing),
        ).toContain('BASE_PERIOD_KIND_INVALID');
        expect(
            validateProgram(draft({ ...base, growth: terms, goalAmount: 5000 }), growing),
        ).toContain('GOAL_NOT_APPLICABLE');
        expect(validateProgram(draft({ growth: terms }), rules)).toContain('GROWTH_NOT_APPLICABLE');
    });

    it('accepts a complete draft with explicit absence of limits and base period', () => {
        expect(validateProgram(draft(), rules)).toEqual([]);
        expect(
            validateProgram(
                draft({
                    limitPerParticipant: 10,
                    limitProgram: 100,
                    goalAmount: 500,
                    basePeriodFrom: '2026-01-01',
                    basePeriodTo: '2026-12-31',
                }),
                rules,
            ),
        ).toEqual([]);
    });

    it.each([
        [{ periodTo: '2026-12-31' }, 'PERIOD_INVALID'],
        [{ currency: 'rub' }, 'CURRENCY_INVALID'],
        [{ metric: 'margin' }, 'METRIC_NOT_ALLOWED'],
        [{ settlementInterval: 'week' }, 'INTERVAL_NOT_ALLOWED'],
        [{ goalKind: 'growth' }, 'GOAL_KIND_NOT_ALLOWED'],
        [{ budgetPolicy: 'ignore' }, 'BUDGET_POLICY_NOT_ALLOWED'],
        [{ goalAmount: 0 }, 'GOAL_AMOUNT_INVALID'],
        [{ limitProgram: 0 }, 'LIMIT_INVALID'],
        [{ limitPerParticipant: 200, limitProgram: 100 }, 'LIMIT_INVALID'],
        [{ basePeriodFrom: '2026-01-01' }, 'BASE_PERIOD_INVALID'],
        [
            { metric: 'volume', basePeriodFrom: '2026-01-01', basePeriodTo: '2026-06-30' },
            'BASE_PERIOD_NOT_FOR_VOLUME',
        ],
        [{ basePeriodFrom: '2026-06-01', basePeriodTo: '2027-02-01' }, 'BASE_PERIOD_INVALID'],
        [{ scale: [{ threshold: 1, ratePercent: 11 }] }, 'RATE_ABOVE_TEMPLATE_MAXIMUM'],
        [{ scale: [] }, 'EMPTY'],
    ])('refuses %j with %s', (patch, code) => {
        expect(validateProgram(draft(patch), rules)).toContain(code);
    });

    it('refuses a money goal, own or per participant, beside a kilogram scale', () => {
        const volume = { ...rules, metrics: ['volume'], goalKinds: ['threshold', 'agreed'] };
        for (const patch of [{ goalKind: 'agreed' }, { goalAmount: 500 }]) {
            const bad = draft({ metric: 'volume', goalKind: 'threshold', ...patch });
            expect(validateProgram(bad, volume)).toContain('VOLUME_GOAL_NOT_ALLOWED');
        }
    });

    it('refuses a goal kind or policy the template does not list', () => {
        expect(validateProgram(draft(), { ...rules, goalKinds: undefined })).toContain(
            'GOAL_KIND_NOT_ALLOWED',
        );
    });
});

describe('validateJoin', () => {
    it('accepts absent and valid figures, refuses invalid ones', () => {
        expect(validateJoin(null, null)).toEqual([]);
        expect(validateJoin(100, 0)).toEqual([]);
        expect(validateJoin(0, -1)).toEqual(['GOAL_AMOUNT_INVALID', 'BASE_AMOUNT_INVALID']);
    });
});

describe('canMoveProgram', () => {
    it('follows the lifecycle and never leaves ended', () => {
        expect(canMoveProgram('draft', 'approval')).toBe(true);
        expect(canMoveProgram('draft', 'active')).toBe(false);
        expect(canMoveProgram('approval', 'active')).toBe(true);
        expect(canMoveProgram('approval', 'draft')).toBe(true);
        expect(canMoveProgram('approval', 'ended')).toBe(false);
        expect(canMoveProgram('draft', 'suspended')).toBe(false);
        expect(canMoveProgram('active', 'suspended')).toBe(true);
        expect(canMoveProgram('suspended', 'active')).toBe(true);
        expect(canMoveProgram('suspended', 'ended')).toBe(true);
        expect(canMoveProgram('ended', 'active')).toBe(false);
    });
});

describe('goal of a participant by goal kind', () => {
    it('asks for the commitment, the agreed figure or nothing', () => {
        expect(goalKindIssues('threshold', null, null)).toEqual([]);
        expect(goalKindIssues('commitment', null, null)).toEqual(['GOAL_COMMITMENT_REQUIRED']);
        expect(goalKindIssues('commitment', null, 'c')).toEqual([]);
        expect(goalKindIssues('agreed', null, null)).toEqual(['GOAL_AMOUNT_REQUIRED']);
        expect(goalKindIssues('agreed', 10, 'c')).toEqual(['GOAL_AMBIGUOUS']);
    });
});
