import { onMounted, ref, watch, type Ref } from 'vue';
import {
    fetchPartnerCounterparties,
    linkPartnerCounterparty,
    partnerErrorKey,
    unlinkPartnerCounterparty,
    type PartnerCounterpartyItem,
} from '../api/partners';
import { fetchCustomersPage, type CustomerListItem } from '../api/customers';

const PAGE = 20;

export interface PartnerCounterpartiesState {
    items: Ref<PartnerCounterpartyItem[]>;
    totalItems: Ref<number>;
    page: Ref<number>;
    pageSize: number;
    loading: Ref<boolean>;
    error: Ref<string>;
    term: Ref<string>;
    candidates: Ref<CustomerListItem[]>;
    reload: () => Promise<void>;
    search: () => Promise<void>;
    link: (counterpartyId: string) => Promise<boolean>;
    unlink: (counterpartyId: string) => Promise<boolean>;
}

// The counterparties of one partner, shown by reference; requisites are edited on the counterparty only.
export function usePartnerCounterparties(partnerId: Ref<string>): PartnerCounterpartiesState {
    const items = ref<PartnerCounterpartyItem[]>([]);
    const totalItems = ref(0);
    const page = ref(1);
    const loading = ref(false);
    const error = ref('');
    const term = ref('');
    const candidates = ref<CustomerListItem[]>([]);

    async function reload(): Promise<void> {
        loading.value = true;
        try {
            const result = await fetchPartnerCounterparties(
                partnerId.value,
                PAGE,
                (page.value - 1) * PAGE,
            );
            items.value = result.items;
            totalItems.value = result.totalItems;
        } catch (e) {
            console.warn('[partners] could not load the counterparties:', e);
            error.value = 'partners.counterparties.loadFailed';
        } finally {
            loading.value = false;
        }
    }

    async function search(): Promise<void> {
        const text = term.value.trim();
        if (!text) {
            candidates.value = [];
            return;
        }
        try {
            candidates.value = (
                await fetchCustomersPage({ search: text, status: 'active', take: 10 })
            ).items;
        } catch (e) {
            console.warn('[partners] could not search the counterparties:', e);
        }
    }

    async function change(action: () => Promise<void>): Promise<boolean> {
        error.value = '';
        try {
            await action();
            await reload();
            return true;
        } catch (e) {
            console.warn('[partners] could not change the counterparties:', e);
            error.value = partnerErrorKey(e, 'partners.counterparties.changeFailed');
            return false;
        }
    }

    watch([partnerId, page], () => void reload());
    onMounted(reload);

    return {
        items,
        totalItems,
        page,
        pageSize: PAGE,
        loading,
        error,
        term,
        candidates,
        reload,
        search,
        link: id => change(() => linkPartnerCounterparty(partnerId.value, id)),
        unlink: id => change(() => unlinkPartnerCounterparty(partnerId.value, id)),
    };
}
