import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { storeToRefs } from 'pinia';
import type { SelectOption } from '@mivend/ui-kit';
import { fetchCounterpartyGroups } from '../api/territoryControl';
import { MAX_SYNC_INTERVAL, MIN_SYNC_INTERVAL } from '../api/partnerSync';
import { usePartnerSyncStore } from '../stores/partnerSync';

export interface PartnerSyncForm {
    groupId: Ref<string>;
    interval: Ref<string>;
    options: Ref<SelectOption[]>;
    intervalValid: ComputedRef<boolean>;
    canSave: ComputedRef<boolean>;
    submit: () => Promise<void>;
    turnOff: () => Promise<void>;
}

export function parseInterval(text: string): number | null {
    const n = Number(text);
    return text.trim() !== '' &&
        Number.isInteger(n) &&
        n >= MIN_SYNC_INTERVAL &&
        n <= MAX_SYNC_INTERVAL
        ? n
        : null;
}

// Draft group and interval live here; the stored state is the store's.
export function usePartnerSync(choose: string): PartnerSyncForm & {
    store: ReturnType<typeof usePartnerSyncStore>;
} {
    const store = usePartnerSyncStore();
    const { settings, saving } = storeToRefs(store);
    const groupId = ref('');
    const interval = ref('');
    const options = ref<SelectOption[]>([{ value: '', label: choose }]);

    const intervalValid = computed(() => parseInterval(interval.value) !== null);
    const canSave = computed(() => !saving.value && groupId.value !== '' && intervalValid.value);

    let applying = false;
    let groupTouched = false;
    let intervalTouched = false;
    watch(groupId, () => (groupTouched ||= !applying), { flush: 'sync' });
    watch(interval, () => (intervalTouched ||= !applying), { flush: 'sync' });

    function applyStored(): void {
        const value = settings.value;
        if (!value) return;
        applying = true;
        if (!groupTouched) groupId.value = value.group?.erpId ?? '';
        if (!intervalTouched) interval.value = String(value.intervalMinutes);
        applying = false;
    }

    watch(settings, applyStored);

    function releaseDraft(): void {
        groupTouched = false;
        intervalTouched = false;
        applyStored();
    }

    async function loadGroups(): Promise<void> {
        try {
            const groups = await fetchCounterpartyGroups();
            options.value = [
                { value: '', label: choose },
                ...groups.map(g => ({
                    value: g.erpId,
                    label: `${g.path ? `${g.path} › ` : ''}${g.name} (${g.counterparties})`,
                })),
            ];
        } catch (e) {
            console.warn('[partner-sync] could not load the groups:', e);
        }
    }

    async function submit(): Promise<void> {
        if (!canSave.value) return;
        if (await store.save(groupId.value, parseInterval(interval.value))) releaseDraft();
    }

    async function turnOff(): Promise<void> {
        if (await store.save(null, null)) releaseDraft();
    }

    onMounted(() => {
        void store.load();
        void loadGroups();
    });
    return { groupId, interval, options, intervalValid, canSave, submit, turnOff, store };
}
