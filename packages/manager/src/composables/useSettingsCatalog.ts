import { onMounted, ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import { useLatestRequest, useUrlState } from '@mivend/ui-kit';

export interface SettingsCatalog<T> {
    items: ShallowRef<T[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: { q: string; view: string };
    reload: () => void;
}

// A small code-owned catalogue: loaded whole, searched and split by chips in the browser.
export function useSettingsCatalog<T>(fetcher: () => Promise<T[]>): SettingsCatalog<T> {
    const items = shallowRef<T[]>([]);
    const failed = ref(false);
    const { filters } = useUrlState({ q: '', view: 'all' }, { typingKeys: ['q'] });

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetcher();
            } catch (e) {
                console.warn('[settings-catalog] could not load:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result ?? [];
        },
    );
    const reload = (): void => void run();
    onMounted(reload);

    return { items, loading, failed, filters, reload };
}
