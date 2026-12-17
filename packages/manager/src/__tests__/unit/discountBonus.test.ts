import { describe, expect, it } from 'vitest';
import { groupToken } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { conditionsToPartnerFilters } from '../../api/discountBonus';
import { buildDiscountColumns } from '../../components/analytics/discountBonusColumns';
import {
    formatDiscountRow,
    toDiscountRows,
    toTotalRow,
} from '../../components/analytics/discountBonusTable';

const figures = {
    revenueNet: '1000.00',
    retroBonus: '50.00',
    discount: null,
    discountShare: null,
    retroBonusShare: '5.00',
};

describe('discount and retro bonus report', () => {
    it('shows the discount columns only when the discounts data is wired', () => {
        const fields = (on: boolean): string[] => buildDiscountColumns(on).map(c => c.field);

        expect(fields(false)).toEqual(['title', 'revenueNet', 'retroBonus', 'retroBonusShare']);
        expect(fields(true)).toEqual(
            expect.arrayContaining(['discount', 'discountShare', 'revenueNet', 'retroBonus']),
        );
    });

    it('labels a row without an entity as not specified and marks the total row', () => {
        const rows = toDiscountRows(
            [{ dimensionId: '', label: '', withoutPartner: false, ...figures }],
            'Not specified',
            'No partner',
        );

        expect(rows[0].title).toBe('Not specified');
        expect(toTotalRow(figures, 'Total')).toMatchObject({ title: 'Total', isTotal: true });
    });

    it('labels the row of counterparties without a partner apart from an unspecified one', () => {
        const rows = toDiscountRows(
            [{ dimensionId: '', label: '', withoutPartner: true, ...figures }],
            'Not specified',
            'No partner',
        );

        expect(rows[0]).toMatchObject({ title: 'No partner', key: 'without-partner' });
    });

    it('formats shares as percent and leaves an absent discount empty, never zero', () => {
        const row = formatDiscountRow(toTotalRow(figures, 'Total'), 'en');

        expect(row.retroBonusShare).toBe('5.00 %');
        expect(row.discount).toBe('');
        expect(row.discountShare).toBe('');
    });

    it('sends the ids of picked partners with the exclusion flag', () => {
        const filters = conditionsToPartnerFilters([
            {
                columnKey: 'partner',
                operator: 'in',
                value: [groupToken('7', 'A'), groupToken('8', 'B')],
            },
            { columnKey: 'partner', operator: 'notIn', value: [groupToken('9', 'C')] },
            { columnKey: 'customer', operator: 'in', value: ['x'] },
        ]);

        expect(filters).toEqual([{ ids: ['7', '8'] }, { ids: ['9'], exclude: true }]);
    });
});
