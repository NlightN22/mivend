import { describe, it, expect } from 'vitest';
import enSalesPlans from '../../i18n/en/salesPlans';
import ruSalesPlans from '../../i18n/ru/salesPlans';
import { restoreSalesPlansFilters } from '../../api/salesPlansList';
import { conditionsToSalesPlansFilter } from '../../api/salesPlansFilter';
import { SALES_PLAN_STATUSES, SALES_PLAN_STATUS_VARIANT } from '../../api/salesPlans';
import {
    SALES_PLANS_URL_DEFAULTS,
    fromSalesPlansUrlState,
    toSalesPlansUrlState,
} from '../../composables/salesPlansListUrl';
import { metricLabel } from '../../utils/salesPlanMetric';
import {
    minorToInputText,
    parseMajorToMinor,
    proposalGap,
    remainderVariant,
} from '../../utils/salesPlanAmounts';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('sales plans catalogues', () => {
    it('has the same keys in en and ru', () => {
        expect(keys(ruSalesPlans).sort()).toEqual(keys(enSalesPlans).sort());
    });

    it('has a label and a badge variant for every status', () => {
        for (const status of SALES_PLAN_STATUSES) {
            expect(enSalesPlans.status).toHaveProperty(status);
            expect(ruSalesPlans.status).toHaveProperty(status);
            expect(SALES_PLAN_STATUS_VARIANT[status]).toBeTruthy();
        }
    });
});

describe('sales plans list URL state', () => {
    it('round-trips search, chip, conditions, sort and page size', () => {
        const conditions = [{ columnKey: 'number', operator: 'contains' as const, value: '12' }];
        const sort = { field: 'number' as const, dir: 'ASC' as const };
        const url = toSalesPlansUrlState({ search: 'a', view: 'draft', conditions }, sort, 25);
        expect(fromSalesPlansUrlState(url)).toEqual({
            filters: { search: 'a', view: 'draft', conditions },
            sort,
            pageSize: 25,
        });
    });

    it('falls back to defaults for an unknown sort field or page size', () => {
        const parsed = fromSalesPlansUrlState({
            ...SALES_PLANS_URL_DEFAULTS,
            pageSize: 'x',
            sortField: 'owner',
        });
        expect(parsed.pageSize).toBe(10);
        expect(parsed.sort).toEqual({ field: 'periodStart', dir: 'DESC' });
    });

    it('restores a stored view and ignores junk', () => {
        expect(restoreSalesPlansFilters({ search: 5, view: 3, conditions: 3 })).toEqual({
            search: '',
            view: 'all',
            conditions: [],
        });
    });

    it('sends no filter for an empty builder', () => {
        expect(conditionsToSalesPlansFilter([])).toBeUndefined();
    });
});

describe('sales plan amounts', () => {
    it('parses typed major units to minor units', () => {
        expect(parseMajorToMinor('1 250,50')).toBe(125050);
        expect(parseMajorToMinor('7')).toBe(700);
    });

    it('rejects text, negatives and more than two decimals', () => {
        for (const text of ['', 'abc', '-5', '1.234', '1,2,3']) {
            expect(parseMajorToMinor(text)).toBeNull();
        }
    });

    it('parses grouped amounts of both languages and what it shows back', () => {
        expect(parseMajorToMinor('12,000,000.50')).toBe(1200000050);
        expect(parseMajorToMinor('12.000.000,50')).toBe(1200000050);
        expect(parseMajorToMinor(minorToInputText(125050))).toBe(125050);
        expect(parseMajorToMinor(minorToInputText(700))).toBe(700);
    });

    it('labels a metric by its code and falls back to the server name', () => {
        expect([enSalesPlans.metrics.turnover, ruSalesPlans.metrics.turnover]).toContain(
            metricLabel('turnover', 'Server name'),
        );
        expect(metricLabel('unknown-code', 'Server name')).toBe('Server name');
    });

    it('marks over allocation as a problem and an exact split as done', () => {
        expect(remainderVariant(-1)).toBe('danger');
        expect(remainderVariant(0)).toBe('success');
        expect(remainderVariant(500)).toBe('neutral');
    });

    it('shows the gap only when something was proposed', () => {
        expect(proposalGap(null, 100)).toBeNull();
        expect(proposalGap(150, 100)).toBe(50);
        expect(proposalGap(0, 100)).toBe(-100);
    });
});
