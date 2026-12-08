import { describe, expect, it } from 'vitest';
import enCreditTerm from '../../i18n/en/creditTerm';
import ruCreditTerm from '../../i18n/ru/creditTerm';
import {
    BLANK_CREDIT_TERM_FILTERS,
    CREDIT_TERM_VIEWS,
    restoreCreditTermFilters,
    toCreditTermFilter,
} from '../../api/creditTermList';
import {
    CREDIT_TERM_URL_DEFAULTS,
    fromCreditTermUrlState,
    toCreditTermUrlState,
} from '../../composables/creditTermListUrl';
import { toCreditTermRows } from '../../components/credit-term/creditTermRows';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('credit term list', () => {
    it('has the same i18n keys in en and ru', () => {
        expect(keys(ruCreditTerm).sort()).toEqual(keys(enCreditTerm).sort());
    });

    it('sends no filter for the blank state', () => {
        expect(toCreditTermFilter(BLANK_CREDIT_TERM_FILTERS)).toBeUndefined();
    });

    it('maps a chip to the status and the search box to the number digits', () => {
        expect(toCreditTermFilter({ search: ' #12a', view: 'approved', conditions: [] })).toEqual({
            number: { contains: '12' },
            status: { eq: 'approved' },
        });
    });

    it('lets a status condition win over the chip', () => {
        const filter = toCreditTermFilter({
            search: '',
            view: 'approved',
            conditions: [{ columnKey: 'status', operator: 'in', value: ['rejected', 'returned'] }],
        });
        expect(filter?.status).toEqual({ in: ['rejected', 'returned'] });
    });

    it('keeps one chip per view and falls back to all for an unknown one', () => {
        expect(CREDIT_TERM_VIEWS.map(v => v.key)).toEqual([
            'all',
            'submitted',
            'approved',
            'rejected',
        ]);
        expect(restoreCreditTermFilters({ view: 'nope' }).view).toBe('all');
    });

    it('round-trips the URL state and ignores an unknown sort field', () => {
        const url = toCreditTermUrlState(
            { search: '12', view: 'submitted', conditions: [] },
            { field: 'number', dir: 'ASC' },
            25,
        );
        const back = fromCreditTermUrlState(url);
        expect(back.filters.view).toBe('submitted');
        expect(back.sort).toEqual({ field: 'number', dir: 'ASC' });
        expect(back.pageSize).toBe(25);
        const bad = fromCreditTermUrlState({ ...CREDIT_TERM_URL_DEFAULTS, sortField: 'payload' });
        expect(bad.sort.field).toBe('createdAt');
    });

    it('shows the customer name, else the ERP id, in the row', () => {
        const base = {
            id: 'u',
            number: '0000001',
            status: 'submitted',
            counterpartyErpId: 'cp-1',
            currentTermDays: 7,
            requestedExtraDays: 5,
            requestedAmount: null,
            justification: 'j',
            statusReason: null,
            createdAt: '2026-12-08T00:00:00Z',
            decidedAt: null,
        };
        expect(toCreditTermRows([{ ...base, counterpartyName: 'Acme' }])[0].customer).toBe('Acme');
        expect(toCreditTermRows([{ ...base, counterpartyName: null }])[0].customer).toBe('cp-1');
    });
});
