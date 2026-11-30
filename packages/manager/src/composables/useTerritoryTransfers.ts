import { onMounted, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    cancelTerritoryTransfer,
    fetchTerritoryTransfers,
    type TerritoryTransferItem,
} from '../api/territoryTransfers';

export interface TerritoryTransfersState {
    items: Ref<TerritoryTransferItem[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    cancelFailed: Ref<boolean>;
    page: Ref<number>;
    pageSize: Ref<number>;
    reload: () => void;
    cancel: (id: string) => Promise<void>;
}

export function useTerritoryTransfers(
    territoryId: Ref<string>,
    onChanged: () => void,
): TerritoryTransfersState {
    const items = ref<TerritoryTransferItem[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);
    const cancelFailed = ref(false);
    const page = ref(1);
    const pageSize = ref(10);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchTerritoryTransfers(territoryId.value, {
                    take: pageSize.value,
                    skip: (page.value - 1) * pageSize.value,
                });
            } catch (e) {
                console.warn('[territories] could not load the transfers:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result?.items ?? [];
            totalItems.value = result?.totalItems ?? 0;
        },
    );
    const reload = (): void => void run();
    watch([pageSize, territoryId], () => {
        page.value = 1;
    });
    watch([pageSize, page, territoryId], reload);
    onMounted(reload);

    async function cancel(id: string): Promise<void> {
        cancelFailed.value = false;
        try {
            await cancelTerritoryTransfer(id);
            reload();
            onChanged();
        } catch (e) {
            console.warn('[territories] could not cancel the transfer:', e);
            cancelFailed.value = true;
        }
    }

    return { items, totalItems, loading, failed, cancelFailed, page, pageSize, reload, cancel };
}
