import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchSalesChannels, setSalesChannelActive, type SalesChannel } from '../api/salesChannels';

export type ChannelView = 'all' | 'active' | 'inactive';

export interface SalesChannelList {
    visible: ComputedRef<SalesChannel[]>;
    counts: ComputedRef<Record<ChannelView, number>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    search: Ref<string>;
    view: Ref<ChannelView>;
    reload: () => void;
    actionFailed: Ref<boolean>;
    toggleActive: (channel: SalesChannel) => Promise<void>;
}

// The directory is a small dictionary: the server searches, the chips split the answer.
export function useSalesChannelList(): SalesChannelList {
    const items = ref<SalesChannel[]>([]);
    const failed = ref(false);
    const search = ref('');
    const view = ref<ChannelView>('all');
    const actionFailed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchSalesChannels({ search: search.value });
            } catch (e) {
                console.warn('[sales-channels] could not load the channels:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result ?? [];
        },
    );
    const reload = (): void => void run();

    let timer: ReturnType<typeof setTimeout> | undefined;
    watch(search, () => {
        clearTimeout(timer);
        timer = setTimeout(reload, 300);
    });
    onMounted(reload);

    const counts = computed(() => ({
        all: items.value.length,
        active: items.value.filter(c => c.active).length,
        inactive: items.value.filter(c => !c.active).length,
    }));
    const visible = computed(() =>
        items.value.filter(c => view.value === 'all' || c.active === (view.value === 'active')),
    );

    async function toggleActive(channel: SalesChannel): Promise<void> {
        actionFailed.value = false;
        try {
            await setSalesChannelActive(channel.id, !channel.active);
            reload();
        } catch (e) {
            console.warn('[sales-channels] could not change the channel:', e);
            actionFailed.value = true;
        }
    }

    return { visible, counts, loading, failed, search, view, reload, actionFailed, toggleActive };
}
