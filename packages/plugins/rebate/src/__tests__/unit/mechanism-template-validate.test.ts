import { describe, expect, it } from 'vitest';

import { MECHANISM_TEMPLATE_CATALOG } from '../../templates/mechanism-template-catalog';
import {
    draftIssues,
    publishIssues,
    templateDefinition,
} from '../../templates/mechanism-template-validate';
import type { FieldRule, TemplateContent } from '../../templates/mechanism-template.types';

const content = (patch: Partial<TemplateContent> = {}): TemplateContent => ({
    name: 'Volume bonus',
    purpose: null,
    mechanics: ['rebate'],
    documentKinds: ['rebate-agreement'],
    allowedRoles: [],
    fieldRules: [],
    controlLevel: 'standard',
    compatibility: 'largest-benefit',
    metrics: ['turnover'],
    intervals: ['quarter'],
    goalKinds: [],
    budgetPolicies: [],
    joiningModes: [],
    ...patch,
});
const rule = (field: string, patch: Partial<FieldRule> = {}): FieldRule => ({
    field,
    presence: 'optional',
    default: null,
    min: null,
    max: null,
    ...patch,
});

describe('mechanism template validation', () => {
    it('publishes every built-in template that starts published, and keeps incomplete drafts storable', () => {
        for (const t of MECHANISM_TEMPLATE_CATALOG) {
            const c = { ...t, name: null, purpose: null };
            expect(draftIssues(c, true), t.key).toEqual([]);
            if (t.status === 'published') expect(publishIssues(c, true), t.key).toEqual([]);
        }
        expect(draftIssues(content({ mechanics: [], documentKinds: [] }), false)).toEqual([]);
    });

    it('asks for a name only from a template people create', () => {
        expect(draftIssues(content({ name: ' ' }), false)).toEqual(['NAME_INVALID']);
        expect(draftIssues(content({ name: null }), true)).toEqual([]);
    });

    it('takes a default interval only from the codes, and publishes one the template offers', () => {
        const typed = content({
            fieldRules: [rule('settlementInterval', { default: 'quarterly' })],
        });
        expect(draftIssues(typed, false)).toEqual(['FIELD_RULE_INVALID']);
        const other = content({ fieldRules: [rule('settlementInterval', { default: 'year' })] });
        expect(draftIssues(other, false)).toEqual([]);
        expect(publishIssues(other, false)).toEqual(['DEFAULT_OUT_OF_RANGE']);
    });

    it.each([
        ['an unknown code', { mechanics: ['cashback'] }, 'CODE_UNKNOWN'],
        [
            'a reversed range',
            { fieldRules: [rule('ratePercent', { min: 5, max: 1 })] },
            'RANGE_INVALID',
        ],
        [
            'a percent above 100',
            { fieldRules: [rule('ratePercent', { max: 101 })] },
            'RANGE_INVALID',
        ],
        [
            'the same field twice',
            { fieldRules: [rule('basis'), rule('basis')] },
            'FIELD_RULE_INVALID',
        ],
    ])('refuses to store %s', (_name, patch, issue) => {
        expect(draftIssues(content(patch), false)).toContain(issue);
    });

    it.each([
        [
            'a mechanic the document cannot carry',
            { documentKinds: ['special-terms'] },
            'MECHANIC_NOT_ALLOWED',
        ],
        [
            'two rebate documents',
            { documentKinds: ['rebate-agreement', 'rebate-program'] },
            'REBATE_DOCUMENT_AMBIGUOUS',
        ],
        ['a metric no accrual calculates', { metrics: ['retention'] }, 'METRIC_NOT_CALCULATED'],
        [
            'a locked field without a value',
            { fieldRules: [rule('ratePercent', { presence: 'locked' })] },
            'DEFAULT_REQUIRED',
        ],
        [
            'a default outside the range',
            { fieldRules: [rule('ratePercent', { default: '7', max: 5 })] },
            'DEFAULT_OUT_OF_RANGE',
        ],
        [
            'a field of another document',
            { fieldRules: [rule('giftQuantity')] },
            'FIELD_NOT_APPLICABLE',
        ],
        [
            'several mechanics outside an activity',
            { mechanics: ['rebate', 'bundle'] },
            'MECHANICS_NOT_COMBINABLE',
        ],
        [
            'a program without joining settings',
            { documentKinds: ['rebate-program'] },
            'PROGRAM_SETTINGS_MISSING',
        ],
    ])('does not publish %s', (_name, patch, issue) => {
        expect(publishIssues(content(patch), false)).toContain(issue);
    });

    it('gives the rebate documents their kind and the rate ceiling', () => {
        const withCeiling = content({ fieldRules: [rule('ratePercent', { max: 5 })] });
        expect(templateDefinition(withCeiling)).toMatchObject({
            kind: 'agreement',
            maxRatePercent: 5,
        });
        expect(templateDefinition(content({ documentKinds: ['marketing-activity'] })).kind).toBe(
            'other',
        );
    });
});
