import { describe, expect, it } from 'vitest';

import { applyTerms, termIssues, type TermsDraft } from '../../templates/document-terms';
import type { FieldRule } from '../../templates/mechanism-template.types';

const rule = (field: string, patch: Partial<FieldRule> = {}): FieldRule => ({
    field,
    presence: 'optional',
    default: null,
    min: null,
    max: null,
    ...patch,
});

const draft = (patch: Partial<TermsDraft> = {}): TermsDraft => ({
    settlementInterval: 'quarter',
    scale: [{ threshold: 0, ratePercent: 2 }],
    goalAmount: null,
    goalPartnerCommitmentUuid: null,
    limitAmount: null,
    ...patch,
});

describe('applyTerms', () => {
    it('fills an empty locked or hidden field with the default and keeps a typed value', () => {
        const rules = [
            rule('settlementInterval', { presence: 'locked', default: 'year' }),
            rule('limitAmount', { presence: 'hidden', default: '500' }),
            rule('goalAmount', { presence: 'required', default: '900' }),
        ];
        expect(applyTerms(draft({ settlementInterval: '' }), rules)).toMatchObject({
            settlementInterval: 'year',
            limitAmount: 500,
            goalAmount: null,
        });
        expect(applyTerms(draft(), rules).settlementInterval).toBe('quarter');
    });

    it('adds no goal figure next to a commitment', () => {
        const rules = [rule('goalAmount', { presence: 'locked', default: '900' })];
        const linked = applyTerms(draft({ goalPartnerCommitmentUuid: 'c' }), rules);
        expect(linked.goalAmount).toBeNull();
        expect(termIssues(linked, rules)).toEqual(['TERM_GOAL_FIXED']);
    });
});

describe('termIssues', () => {
    it.each([
        [
            'another interval',
            rule('settlementInterval', { presence: 'locked', default: 'year' }),
            {},
            'TERM_INTERVAL_FIXED',
        ],
        [
            'another rate',
            rule('ratePercent', { presence: 'locked', default: '3' }),
            {},
            'TERM_RATE_FIXED',
        ],
        ['a low rate', rule('ratePercent', { min: 5 }), {}, 'TERM_RATE_BELOW_MIN'],
        ['a missing goal', rule('goalAmount', { presence: 'required' }), {}, 'TERM_GOAL_REQUIRED'],
        [
            'a small goal',
            rule('goalAmount', { min: 100 }),
            { goalAmount: 99 },
            'TERM_GOAL_BELOW_MIN',
        ],
        [
            'a large limit',
            rule('limitAmount', { max: 100 }),
            { limitAmount: 101 },
            'TERM_LIMIT_ABOVE_MAX',
        ],
        ['no limit under a ceiling', rule('limitAmount', { max: 100 }), {}, 'TERM_LIMIT_REQUIRED'],
        [
            'a missing commitment',
            rule('commitment', { presence: 'required' }),
            {},
            'TERM_COMMITMENT_REQUIRED',
        ],
        [
            'a hidden commitment set',
            rule('commitment', { presence: 'hidden' }),
            { goalPartnerCommitmentUuid: 'c' },
            'TERM_COMMITMENT_FIXED',
        ],
        [
            'a hidden empty field set',
            rule('limitAmount', { presence: 'hidden' }),
            { limitAmount: 1 },
            'TERM_LIMIT_FIXED',
        ],
    ])('refuses %s', (_name, one, patch, expected) => {
        expect(termIssues(draft(patch), [one])).toEqual([expected]);
    });

    it('takes the copied target of a linked commitment as the goal and ignores fields the document lacks', () => {
        const rules = [
            rule('goalAmount', { presence: 'required' }),
            rule('limitProgram', { presence: 'required' }),
            rule('basis', { presence: 'required' }),
        ];
        expect(
            termIssues(draft({ goalPartnerCommitmentUuid: 'c', goalSnapshotAmount: 500 }), rules),
        ).toEqual([]);
    });

    it('checks the goal range against the copied target of a linked commitment', () => {
        const rules = [rule('goalAmount', { min: 100 })];
        const linked = draft({ goalPartnerCommitmentUuid: 'c', goalSnapshotAmount: 99 });
        expect(termIssues(linked, rules)).toEqual(['TERM_GOAL_BELOW_MIN']);
    });

    it('leaves a rate above the maximum to the template ceiling check', () => {
        expect(termIssues(draft(), [rule('ratePercent', { max: 1 })])).toEqual([]);
    });
});
