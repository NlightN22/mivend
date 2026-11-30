import { onMounted, ref, type Ref } from 'vue';
import { fetchSalesChannels, type SalesChannel } from '../api/salesChannels';
import {
    fetchCounterpartyGroups,
    fetchTerritoryControls,
    setTerritoryControl,
    type CounterpartyGroup,
} from '../api/territoryControl';

export interface TerritoryControlState {
    channels: Ref<SalesChannel[]>;
    groups: Ref<CounterpartyGroup[]>;
    // channel id -> watched group ids
    selected: Ref<Record<string, string[]>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    actionFailed: Ref<boolean>;
    change: (channelId: string, next: string[]) => Promise<void>;
}

export function useTerritoryControl(): TerritoryControlState {
    const channels = ref<SalesChannel[]>([]);
    const groups = ref<CounterpartyGroup[]>([]);
    const selected = ref<Record<string, string[]>>({});
    const loading = ref(true);
    const failed = ref(false);
    const actionFailed = ref(false);

    async function load(): Promise<void> {
        loading.value = true;
        try {
            const [ch, gr, controls] = await Promise.all([
                fetchSalesChannels({ activeOnly: true }),
                fetchCounterpartyGroups(),
                fetchTerritoryControls(),
            ]);
            channels.value = ch;
            groups.value = gr;
            const map: Record<string, string[]> = {};
            for (const c of controls) (map[c.channelId] ??= []).push(c.groupErpId);
            selected.value = map;
            failed.value = false;
        } catch (e) {
            console.warn('[territory-control] could not load the watched groups:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    // One call per changed group; the server treats a repeat as a no-op, so a failed batch is safe to redo.
    async function change(channelId: string, next: string[]): Promise<void> {
        const before = selected.value[channelId] ?? [];
        const added = next.filter(id => !before.includes(id));
        const removed = before.filter(id => !next.includes(id));
        try {
            for (const id of added) await setTerritoryControl(id, channelId, true);
            for (const id of removed) await setTerritoryControl(id, channelId, false);
            selected.value = { ...selected.value, [channelId]: next };
            actionFailed.value = false;
        } catch (e) {
            console.warn('[territory-control] could not change the watched groups:', e);
            actionFailed.value = true;
            await load();
        }
    }

    onMounted(load);
    return { channels, groups, selected, loading, failed, actionFailed, change };
}
