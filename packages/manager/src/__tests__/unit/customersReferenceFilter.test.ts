import { describe, expect, it } from 'vitest';
import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { CUSTOMERS_FILTER_COLUMNS } from '../../api/customersFilter';

describe('customers table reference column', () => {
    const column = CUSTOMERS_FILTER_COLUMNS.find(c => c.key === 'shortName')!;

    it('declares the customer name as a reference column with a lookup', () => {
        expect(column.type).toBe('reference');
        expect(column.operators).toEqual(['in', 'notIn', 'inGroup', 'notInGroup']);
        expect(column.suggest).toBeTypeOf('function');
        expect(column.groupSuggest).toBeTypeOf('function');
    });

    it('sends picked names as the list filter in/notIn', () => {
        expect(
            toVendureFilter(
                [{ columnKey: 'shortName', operator: 'in', value: ['Alpha', 'Beta'] }],
                CUSTOMERS_FILTER_COLUMNS,
            ),
        ).toEqual({ shortName: { in: ['Alpha', 'Beta'] } });
        expect(
            toVendureFilter(
                [{ columnKey: 'shortName', operator: 'notIn', value: ['Gamma'] }],
                CUSTOMERS_FILTER_COLUMNS,
            ),
        ).toEqual({ shortName: { notIn: ['Gamma'] } });
    });

    it('puts INN, manager and branch on the picker, nullable', () => {
        for (const key of ['inn', 'manager', 'branch']) {
            const c = CUSTOMERS_FILTER_COLUMNS.find(col => col.key === key)!;
            expect(c.operators).toEqual(['in', 'notIn']);
            expect(c.nullable).toBe(true);
        }
        expect(CUSTOMERS_FILTER_COLUMNS.find(c => c.key === 'inn')!.type).toBe('reference');
        expect(CUSTOMERS_FILTER_COLUMNS.find(c => c.key === 'manager')!.type).toBe('select');
        expect(CUSTOMERS_FILTER_COLUMNS.find(c => c.key === 'branch')!.type).toBe('select');
    });

    it('filters the customer group as a hierarchy: the whole subtree of the picked group', () => {
        const group = CUSTOMERS_FILTER_COLUMNS.find(c => c.key === 'group')!;
        expect(group.type).toBe('reference');
        expect(group.operators).toEqual(['inGroup', 'notInGroup']);
        expect(group.groupSuggest).toBeTypeOf('function');
        expect(
            toVendureFilter(
                [
                    {
                        columnKey: 'group',
                        operator: 'inGroup',
                        value: ['g-root:Wholesale / Dealers'],
                    },
                ],
                CUSTOMERS_FILTER_COLUMNS,
            ),
        ).toEqual({ erpGroupLabel: { inGroup: ['g-root'] } });
    });

    it('keeps the enum columns on the picker without Not specified', () => {
        for (const key of ['innStatus', 'portalState']) {
            const c = CUSTOMERS_FILTER_COLUMNS.find(col => col.key === key)!;
            expect(c.type).toBe('select');
            expect(c.operators).toEqual(['in', 'notIn']);
            expect(c.nullable).toBeFalsy();
        }
    });
});
