import { describe, expect, it } from 'vitest';
import enLimit from '../../i18n/en/contractLimit';
import ruLimit from '../../i18n/ru/contractLimit';
import {
    justificationProblem,
    LIMIT_STATUSES,
    limitStatusVariant,
    validDays,
    validLimit,
} from '../../api/contractLimitRules';

describe('limit figure formats', () => {
    it('applies the server formats', () => {
        expect(validLimit('10.25')).toBe(true);
        expect(validLimit('10.255')).toBe(false);
        expect(validLimit('-1')).toBe(false);
        expect(validDays('36500')).toBe(true);
        expect(validDays('36501')).toBe(false);
        expect(validDays('1.5')).toBe(false);
    });
});

describe('statuses', () => {
    it('maps every status to a chip variant and an unknown one to neutral', () => {
        expect(limitStatusVariant('approved')).toBe('success');
        expect(limitStatusVariant('rejected')).toBe('danger');
        expect(limitStatusVariant('stale')).toBe('warning');
        expect(limitStatusVariant('submitted')).toBe('info');
        expect(limitStatusVariant('cancelled')).toBe('neutral');
        expect(limitStatusVariant('something-new')).toBe('neutral');
    });
});

describe('limit change texts', () => {
    it.each([
        ['en', enLimit],
        ['ru', ruLimit],
    ])('%s names every request status', (_lang, catalogue) => {
        for (const status of LIMIT_STATUSES) expect(catalogue.status[status]).toBeTruthy();
    });
});

describe('justification check', () => {
    it('asks for at least 40 characters and no template section left in brackets', () => {
        expect(justificationProblem('  short  ')).toBe('short');
        expect(justificationProblem('x'.repeat(39))).toBe('short');
        expect(justificationProblem('x'.repeat(40))).toBeNull();
        expect(justificationProblem(`${'x'.repeat(40)} <fill in>`)).toBe('placeholder');
        expect(justificationProblem(`${'x'.repeat(40)} 6 > 4`)).toBeNull();
    });

    it.each([
        ['en', enLimit],
        ['ru', ruLimit],
    ])('%s has a template with all four sections and an example', (_lang, catalogue) => {
        expect(catalogue.template.split('\n\n')).toHaveLength(4);
        expect(justificationProblem(catalogue.example)).toBeNull();
    });
});
