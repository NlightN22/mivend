// @vitest-environment jsdom
import { mount, type VueWrapper } from '@vue/test-utils';
import PrimeVue from 'primevue/config';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';

import AdvancedDataTableGrid from '../../components/MvAdvancedDataTable/AdvancedDataTableGrid.vue';
import type { AdvancedDataTableColumn } from '../../components/MvAdvancedDataTable/advancedDataTableTypes';
import type { DataTableState } from '../../composables/useDataTableState';

const COLUMN = { field: 'name', header: 'Name', filterConfig: { type: 'none' } };

function mountGrid(showAllRows: boolean): VueWrapper {
    const rows = Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, name: `Row ${i}` }));
    return mount(AdvancedDataTableGrid, {
        global: { plugins: [PrimeVue] },
        props: {
            rows,
            columns: [COLUMN] as unknown as AdvancedDataTableColumn[],
            loading: false,
            showSkeleton: false,
            dataKey: 'id',
            totalItems: 30,
            rowsPerPageOptions: [10, 20, 50],
            emptyMessage: 'none',
            remountKey: 0,
            tableState: ref({ pageSize: 10, sort: [], filters: {} } as unknown as DataTableState)
                .value,
            selectable: false,
            headerCheckbox: { checked: false, indeterminate: false },
            selectableRowCount: 0,
            isRowSelected: () => false,
            rowSelectable: () => true,
            isFiltered: () => false,
            sortIconFor: () => defineComponent({ render: () => null }),
            defaultCellText: (f: string, r: unknown) => String((r as Record<string, unknown>)[f]),
            showAllRows,
            first: 0,
            columnFilters: {},
        },
    });
}

describe('AdvancedDataTableGrid showAllRows', () => {
    beforeAll(() => {
        vi.stubGlobal('matchMedia', () => ({
            matches: false,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        }));
    });

    it('slices to the page size by default', () => {
        expect(mountGrid(false).findAll('tbody tr')).toHaveLength(10);
    });

    it('renders every row of the server page and still counts pages of the page size', () => {
        const wrapper = mountGrid(true);
        expect(wrapper.findAll('tbody tr')).toHaveLength(25);
        expect(wrapper.findAll('button.p-paginator-page')).toHaveLength(Math.ceil(30 / 10));
    });
});
