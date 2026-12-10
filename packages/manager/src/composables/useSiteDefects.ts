import { onMounted, ref, watch, type Ref } from 'vue';
import { fetchSiteDefects, type PartnerSiteItem } from '../api/partnerSites';

export interface SiteDefectsState {
    items: Ref<PartnerSiteItem[]>;
    totalItems: Ref<number>;
    page: Ref<number>;
    pageSize: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

// The fix queue: server-side paging only, the order is fixed by the server.
export function useSiteDefects(): SiteDefectsState {
    const items = ref<PartnerSiteItem[]>([]);
    const totalItems = ref(0);
    const page = ref(1);
    const pageSize = ref(20);
    const loading = ref(false);
    const failed = ref(false);
    let latest = 0;

    async function reload(): Promise<void> {
        const mine = ++latest;
        loading.value = true;
        failed.value = false;
        try {
            const result = await fetchSiteDefects(
                pageSize.value,
                (page.value - 1) * pageSize.value,
            );
            if (mine !== latest) return;
            items.value = result.items;
            totalItems.value = result.totalItems;
        } catch (e) {
            if (mine !== latest) return;
            console.warn('[partners] could not load the site defects:', e);
            failed.value = true;
        } finally {
            if (mine === latest) loading.value = false;
        }
    }

    watch(pageSize, () => {
        if (page.value === 1) void reload();
        else page.value = 1;
    });
    watch(page, () => void reload());
    onMounted(reload);

    return { items, totalItems, page, pageSize, loading, failed, reload };
}
