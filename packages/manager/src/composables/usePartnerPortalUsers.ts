import { onMounted, ref, watch, type Ref } from 'vue';
import { fetchPartnerPortalUsers, type PartnerPortalCounterparty } from '../api/partnerPortalUsers';

const DEFAULT_PAGE = 20;

interface PartnerPortalUsers {
    items: Ref<PartnerPortalCounterparty[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
    loadMore: () => Promise<void>;
}

// Read only: the portal logins of the partner's counterparties, loaded a page at a time.
export function usePartnerPortalUsers(
    partnerId: Ref<string>,
    pageSize = DEFAULT_PAGE,
    enabled = true,
): PartnerPortalUsers {
    const items = ref<PartnerPortalCounterparty[]>([]);
    const totalItems = ref(0);
    const loading = ref(false);
    const failed = ref(false);
    let request = 0;

    async function load(append: boolean): Promise<void> {
        if (!enabled) return;
        const mine = ++request;
        loading.value = true;
        failed.value = false;
        try {
            const page = await fetchPartnerPortalUsers(
                partnerId.value,
                pageSize,
                append ? items.value.length : 0,
            );
            if (mine !== request) return;
            items.value = append ? [...items.value, ...page.items] : page.items;
            totalItems.value = page.totalItems;
        } catch (e) {
            if (mine !== request) return;
            console.warn('[partners] could not load the portal users:', e);
            failed.value = true;
        } finally {
            if (mine === request) loading.value = false;
        }
    }

    watch(partnerId, () => void load(false));
    onMounted(() => void load(false));

    return {
        items,
        totalItems,
        loading,
        failed,
        reload: () => load(false),
        loadMore: () => load(true),
    };
}
