import { describe, expect, it } from 'vitest';
import enLimit from '../../i18n/en/contractLimit';
import ruLimit from '../../i18n/ru/contractLimit';
import {
    buildLimitInput,
    justificationProblem,
    LIMIT_STATUSES,
    limitStatusVariant,
    rowFor,
    rowProblems,
    validDays,
    validLimit,
    violationMessage,
    type LimitRow,
} from '../../api/contractLimitRules';

const row = (over: Partial<LimitRow> = {}): LimitRow => ({
    contractId: '1',
    name: 'A',
    currentLimit: '1000.00',
    currentDays: 30,
    limit: '1000',
    days: '30',
    ...over,
});

describe('limit change input', () => {
    it('prefills a row with the current figures and sends nothing while untouched', () => {
        const r = rowFor({ id: '1', name: 'A', creditLimit: '1000.00', debtDaysLimit: 30 });
        expect(r).toMatchObject({ limit: '1000', days: '30' });
        expect(buildLimitInput('9', [r], null)).toBeNull();
    });

    it('sends only the figures that differ and leaves untouched rows out', () => {
        const input = buildLimitInput(
            '9',
            [row({ limit: '1500.5' }), row({ contractId: '2' })],
            'why',
        );
        expect(input).toEqual({
            counterpartyId: '9',
            justification: 'why',
            lines: [{ contractId: '1', requestedLimit: '1500.5', requestedDebtDays: null }],
        });
    });

    it('treats a contract without a limit as changed once an amount is entered, and an empty field as keep', () => {
        const fresh = row({ currentLimit: null, currentDays: null, limit: '0', days: '' });
        expect(buildLimitInput('9', [fresh], null)?.lines).toEqual([
            { contractId: '1', requestedLimit: '0', requestedDebtDays: null },
        ]);
        expect(buildLimitInput('9', [{ ...fresh, limit: '' }], null)).toBeNull();
    });

    it('refuses to build while any figure is malformed', () => {
        expect(buildLimitInput('9', [row({ limit: '12,5' })], null)).toBeNull();
        expect(rowProblems(row({ limit: 'x', days: '99999' }))).toEqual(['limit', 'days']);
    });

    it('applies the server formats', () => {
        expect(validLimit('10.25')).toBe(true);
        expect(validLimit('10.255')).toBe(false);
        expect(validLimit('-1')).toBe(false);
        expect(validDays('36500')).toBe(true);
        expect(validDays('36501')).toBe(false);
        expect(validDays('1.5')).toBe(false);
    });
});

describe('statuses and violations', () => {
    it('maps every status to a chip variant and an unknown one to neutral', () => {
        expect(limitStatusVariant('approved')).toBe('success');
        expect(limitStatusVariant('rejected')).toBe('danger');
        expect(limitStatusVariant('stale')).toBe('warning');
        expect(limitStatusVariant('submitted')).toBe('info');
        expect(limitStatusVariant('cancelled')).toBe('neutral');
        expect(limitStatusVariant('something-new')).toBe('neutral');
    });

    it('keys the text by the violation code and keeps a partner breach without cap or name', () => {
        const m = violationMessage({
            code: 'PARTNER_AMOUNT_EXCEEDED',
            cap: null,
            requested: null,
            exceededBy: 500,
            subjectName: 'partner',
        });
        expect(m.key).toBe('contracts.limit.violation.PARTNER_AMOUNT_EXCEEDED');
        expect(m.params).toMatchObject({ cap: null, requested: null, excess: 500 });
    });
});

describe('limit change texts', () => {
    it.each([
        ['en', enLimit],
        ['ru', ruLimit],
    ])('%s names every request status and every violation code', (_lang, catalogue) => {
        for (const status of LIMIT_STATUSES) expect(catalogue.status[status]).toBeTruthy();
        for (const code of [
            'PARTNER_AMOUNT_EXCEEDED',
            'PARTNER_TERM_EXCEEDED',
            'COUNTERPARTY_DAYS_EXCEEDED',
            'OTHER',
        ]) {
            expect(catalogue.violation[code as keyof typeof catalogue.violation]).toBeTruthy();
        }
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
