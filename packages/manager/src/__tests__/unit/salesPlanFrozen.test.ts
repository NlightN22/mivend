import { describe, expect, it } from 'vitest';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { fitColumnWidths } from '@mivend/ui-kit/src/utils/fitColumnWidths';
import enFrozen from '../../i18n/en/salesPlanFrozen';
import ruFrozen from '../../i18n/ru/salesPlanFrozen';
import { frozenOptions } from '../../api/salesPlanFrozen';
import {
    buildFrozenCustomerColumns,
    buildFrozenPairColumns,
} from '../../components/sales-plans/salesPlanFrozenColumns';
import { SALES_PLAN_TABS } from '../../composables/useSalesPlanTab';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('frozen composition tabs', () => {
    it('has the same keys in en and ru and a label for every tab and column', () => {
        expect(keys(ruFrozen).sort()).toEqual(keys(enFrozen).sort());
        for (const tab of SALES_PLAN_TABS) expect(enFrozen.tabs).toHaveProperty(tab);
    });

    it('sends search, builder conditions on the server field names, sort and the page', () => {
        const options = frozenOptions<Record<string, unknown>>({
            filters: {
                search: ' bolt ',
                conditions: [{ columnKey: 'productTerritory', operator: 'in', value: ['4'] }],
            },
            columns: toFilterColumns(buildFrozenPairColumns()),
            sort: { field: 'productName', dir: 'DESC' },
            take: 10,
            skip: 20,
        });
        expect(options).toMatchObject({
            search: 'bolt',
            sort: { productName: 'DESC' },
            take: 10,
            skip: 20,
        });
        expect(JSON.stringify(options.filter)).toContain('"productTerritoryId":{"in":["4"]}');
    });

    it('filters the plan amount in minor units', () => {
        const options = frozenOptions<Record<string, unknown>>({
            filters: {
                search: '',
                conditions: [{ columnKey: 'amount', operator: 'gt', value: '12' }],
            },
            columns: toFilterColumns(buildFrozenCustomerColumns()),
            sort: { field: 'customer', dir: 'ASC' },
            take: 10,
            skip: 0,
        });
        expect(options.search).toBeUndefined();
        expect(JSON.stringify(options.filter)).toContain('"amount":{"gt":1200}');
    });

    it('keeps the composition column beside the customer total on a 1280 px screen', () => {
        const { dropped } = fitColumnWidths(buildFrozenCustomerColumns(true), 1008);
        expect([...dropped]).toEqual(['proposal']);
    });
});
