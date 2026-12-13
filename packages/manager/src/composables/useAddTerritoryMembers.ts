import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit/src/composables/useLatestRequest';
import { fetchCustomersPage, type CustomerListItem } from '../api/customers';
import { conditionsToCustomersFilter } from '../api/customersFilter';
import { addTerritoryPartners } from '../api/territories';
import { serverMessage } from '../api/territoryProductRules';
import { useTerritoryFill, type TerritoryFillState } from './useTerritoryFill';

const SEARCH_DELAY_MS = 300;
const CANDIDATE_TAKE = 20;

export interface AddTerritoryMembersState {
    fill: TerritoryFillState;
    term: Ref<string>;
    results: Ref<CustomerListItem[]>;
    loading: Ref<boolean>;
    hasCriteria: ComputedRef<boolean>;
    picked: Ref<Map<string, string>>;
    saving: Ref<boolean>;
    saveFailed: Ref<boolean>;
    saveMessage: Ref<string>;
    toggle: (customer: CustomerListItem) => void;
    submit: () => Promise<boolean>;
}

// Candidates come from the customers the caller may list, narrowed by name and manager conditions or the
// caller's whole team; "add all found" is the bounded territory fill over the same criteria.
export function useAddTerritoryMembers(territoryId: Ref<string>): AddTerritoryMembersState {
    const fill = useTerritoryFill(territoryId);
    const term = ref('');
    const results = ref<CustomerListItem[]>([]);
    const hasCriteria = computed(
        () => term.value.trim() !== '' || fill.conditions.value.length > 0 || fill.myTeam.value,
    );
    const { loading, run, cancel } = useLatestRequest(
        async () =>
            (
                await fetchCustomersPage({
                    search: term.value.trim() || undefined,
                    status: 'active',
                    take: CANDIDATE_TAKE,
                    filter: conditionsToCustomersFilter(fill.conditions.value),
                    myTeam: fill.myTeam.value || undefined,
                })
            ).items,
        items => {
            results.value = items;
        },
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    watch(
        [term, fill.conditions, fill.myTeam],
        () => {
            clearTimeout(timer);
            fill.search.value = term.value;
            fill.reset();
            if (!hasCriteria.value) {
                cancel();
                results.value = [];
                return;
            }
            timer = setTimeout(() => void run(), SEARCH_DELAY_MS);
        },
        { deep: true },
    );
    onBeforeUnmount(() => clearTimeout(timer));

    const picked = ref(new Map<string, string>());
    const partnerOf = new Map<string, string>();
    const saving = ref(false);
    const saveFailed = ref(false);
    const saveMessage = ref('');

    function toggle(customer: CustomerListItem): void {
        const partnerId = customer.currentPartner?.id;
        if (!partnerId) return;
        const next = new Map(picked.value);
        if (next.delete(customer.id)) partnerOf.delete(customer.id);
        else {
            next.set(customer.id, customer.shortName);
            partnerOf.set(customer.id, partnerId);
        }
        picked.value = next;
    }

    async function submit(): Promise<boolean> {
        saveFailed.value = false;
        saveMessage.value = '';
        if (picked.value.size === 0) return false;
        saving.value = true;
        try {
            await addTerritoryPartners(territoryId.value, [...new Set(partnerOf.values())]);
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
        fill,
        term,
        results,
        loading,
        hasCriteria,
        picked,
        saving,
        saveFailed,
        saveMessage,
        toggle,
        submit,
    };
}
