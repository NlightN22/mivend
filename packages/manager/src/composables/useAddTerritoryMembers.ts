import { ref, watch, type Ref } from 'vue';
import { useDebouncedSearch, type DebouncedSearch } from './useDebouncedSearch';
import { fetchCustomersPage, type CustomerListItem } from '../api/customers';
import { addTerritoryMembers, fetchNextEffectiveDate } from '../api/territories';
import { serverMessage } from '../api/territoryProductRules';

export interface AddTerritoryMembersState {
    search: DebouncedSearch<CustomerListItem[]>;
    picked: Ref<Map<string, string>>;
    // The start of the next plan period; empty for a primary territory, whose members start today.
    startsOn: Ref<string>;
    saving: Ref<boolean>;
    saveFailed: Ref<boolean>;
    saveMessage: Ref<string>;
    toggle: (customer: CustomerListItem) => void;
    submit: () => Promise<boolean>;
}

// Candidates come from the customers the caller may list; the server re-checks visibility and the channel.
export function useAddTerritoryMembers(
    territoryId: Ref<string>,
    isProduct: boolean,
): AddTerritoryMembersState {
    const search = useDebouncedSearch<CustomerListItem[]>(
        async term =>
            (await fetchCustomersPage({ search: term, status: 'active', take: 20 })).items,
        [],
    );
    const picked = ref(new Map<string, string>());
    const startsOn = ref('');
    watch(
        picked,
        async chosen => {
            if (!isProduct) return;
            try {
                const day = await fetchNextEffectiveDate(territoryId.value, [...chosen.keys()]);
                if (picked.value === chosen) startsOn.value = day;
            } catch (e) {
                console.warn('[territories] could not date the change:', e);
            }
        },
        { immediate: true },
    );
    const saving = ref(false);
    const saveFailed = ref(false);
    const saveMessage = ref('');

    function toggle(customer: CustomerListItem): void {
        const next = new Map(picked.value);
        if (!next.delete(customer.id)) next.set(customer.id, customer.shortName);
        picked.value = next;
    }

    async function submit(): Promise<boolean> {
        saveFailed.value = false;
        saveMessage.value = '';
        if (picked.value.size === 0) return false;
        saving.value = true;
        try {
            await addTerritoryMembers(territoryId.value, [...picked.value.keys()]);
            return true;
        } catch (e) {
            console.warn('[territories] could not add the members:', e);
            saveFailed.value = true;
            saveMessage.value = serverMessage(e);
            return false;
        } finally {
            saving.value = false;
        }
    }

    return {
        search,
        picked,
        startsOn,
        saving,
        saveFailed,
        saveMessage,
        toggle,
        submit,
    };
}
