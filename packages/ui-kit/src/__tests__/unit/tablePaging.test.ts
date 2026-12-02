import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { useTablePaging } from '../../components/MvAdvancedDataTable/useTablePaging';
import type { DataTableState } from '../../composables/useDataTableState';

function setup(page: number, pageSize = 10) {
    const pageRef = ref(page);
    const totalRef = ref(0);
    const tableState = ref({ pageSize, filters: {} } as unknown as DataTableState);
    const onResetPage = vi.fn();
    const paging = useTablePaging({
        tableState,
        page: () => pageRef.value,
        totalItems: () => totalRef.value,
        conditions: ref([]),
        onResetPage,
        onPageChange: () => undefined,
    });
    return { paging, pageRef, totalRef, tableState, onResetPage };
}

describe('useTablePaging', () => {
    it('opens on the page the parent already has, not on the first one', () => {
        expect(setup(3).paging.first.value).toBe(20);
        expect(setup(1).paging.first.value).toBe(0);
    });

    it('follows the page and the page size the parent changes', async () => {
        const { paging, pageRef, tableState } = setup(1);
        pageRef.value = 4;
        await nextTick();
        expect(paging.first.value).toBe(30);
        tableState.value.pageSize = 25;
        await nextTick();
        expect(paging.first.value).toBe(75);
    });

    it('restores the page when the total arrives after the paginator clamped it', async () => {
        const { paging, totalRef } = setup(3);
        paging.first.value = 0;
        totalRef.value = 93;
        await nextTick();
        expect(paging.first.value).toBe(20);
    });

    it('does not ask the parent to reset the page on mount', async () => {
        const { onResetPage } = setup(3);
        await nextTick();
        expect(onResetPage).not.toHaveBeenCalled();
    });
});
