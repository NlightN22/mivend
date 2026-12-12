import { onMounted, ref, watch, type Ref } from 'vue';
import {
    fetchPartnerSites,
    linkPartnerSite,
    unlinkPartnerSite,
    type PartnerSiteItem,
} from '../api/partnerSites';
import { partnerErrorKey } from '../api/partners';

const DEFAULT_PAGE = 10;

export interface PartnerSitesState {
    items: Ref<PartnerSiteItem[]>;
    totalItems: Ref<number>;
    loaded: Ref<boolean>;
    page: Ref<number>;
    pageSize: number;
    loading: Ref<boolean>;
    error: Ref<string>;
    link: (siteId: string) => Promise<boolean>;
    unlink: (siteId: string) => Promise<boolean>;
}

export function usePartnerSites(
    partnerId: Ref<string>,
    pageSize = DEFAULT_PAGE,
): PartnerSitesState {
    const items = ref<PartnerSiteItem[]>([]);
    const totalItems = ref(0);
    const loaded = ref(false);
    const page = ref(1);
    const loading = ref(false);
    const error = ref('');

    async function reload(): Promise<void> {
        loading.value = true;
        try {
            const result = await fetchPartnerSites(
                partnerId.value,
                pageSize,
                (page.value - 1) * pageSize,
            );
            items.value = result.items;
            totalItems.value = result.totalItems;
            loaded.value = true;
            if (!result.items.length && page.value > 1) page.value -= 1;
        } catch (e) {
            console.warn('[partners] could not load the sites:', e);
            error.value = 'partners.sites.loadFailed';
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
            console.warn('[partners] could not change the sites:', e);
            error.value = partnerErrorKey(e, 'partners.sites.changeFailed');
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
        link: id => change(() => linkPartnerSite(partnerId.value, id)),
        unlink: id => change(() => unlinkPartnerSite(partnerId.value, id)),
    };
}
