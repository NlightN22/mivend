import { onMounted, ref, watch, type Ref } from 'vue';
import {
    fetchPartnerCounterparties,
    linkPartnerCounterparty,
    partnerErrorKey,
    unlinkPartnerCounterparty,
    type PartnerCounterpartyItem,
} from '../api/partners';

const DEFAULT_PAGE = 20;

export interface PartnerCounterpartiesState {
    items: Ref<PartnerCounterpartyItem[]>;
    totalItems: Ref<number>;
    loaded: Ref<boolean>;
    page: Ref<number>;
    pageSize: number;
    loading: Ref<boolean>;
    error: Ref<string>;
    reload: () => Promise<void>;
    link: (counterpartyId: string) => Promise<boolean>;
    unlink: (counterpartyId: string) => Promise<boolean>;
}

// The counterparties of one partner, shown by reference; requisites are edited on the counterparty only.
export function usePartnerCounterparties(
    partnerId: Ref<string>,
    pageSize = DEFAULT_PAGE,
): PartnerCounterpartiesState {
    const items = ref<PartnerCounterpartyItem[]>([]);
    const totalItems = ref(0);
    const loaded = ref(false);
    const page = ref(1);
    const loading = ref(false);
    const error = ref('');

    async function reload(): Promise<void> {
        loading.value = true;
        try {
            const result = await fetchPartnerCounterparties(
                partnerId.value,
                pageSize,
                (page.value - 1) * pageSize,
            );
            items.value = result.items;
            totalItems.value = result.totalItems;
            loaded.value = true;
        } catch (e) {
            console.warn('[partners] could not load the counterparties:', e);
            error.value = 'partners.counterparties.loadFailed';
        } finally {
            loading.value = false;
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

    watch(partnerId, () => (loaded.value = false));
    watch([partnerId, page], () => void reload());
    onMounted(reload);

    return {
        items,
        totalItems,
        loaded,
        page,
        pageSize,
        loading,
        error,
        reload,
        link: id => change(() => linkPartnerCounterparty(partnerId.value, id)),
        unlink: id => change(() => unlinkPartnerCounterparty(partnerId.value, id)),
    };
}
