import { onMounted, ref, watch, type Ref } from 'vue';
import { fetchPartnerCounterparties } from '../api/partners';
import { fetchPartnerPortalUsers } from '../api/partnerPortalUsers';
import { fetchPartnerSites } from '../api/partnerSites';

const PORTAL_PAGE = 20;

export interface PartnerCardCounts {
    sites: Ref<number | null>;
    contracts: Ref<number | null>;
    portalUsers: Ref<number | null>;
    portalUsersPartial: Ref<boolean>;
    reload: () => Promise<void>;
}

export function usePartnerCardCounts(
    partnerId: Ref<string>,
    withPortalUsers: boolean,
): PartnerCardCounts {
    const sites = ref<number | null>(null);
    const contracts = ref<number | null>(null);
    const portalUsers = ref<number | null>(null);
    const portalUsersPartial = ref(false);
    let request = 0;

    async function load(): Promise<void> {
        const mine = ++request;
        try {
            const result = await fetchPartnerSites(partnerId.value, 1, 0);
            if (mine === request) sites.value = result.totalItems;
        } catch (e) {
            console.warn('[partners] could not count the sites:', e);
        }
        try {
            const result = await fetchPartnerCounterparties(partnerId.value, 0, 0);
            if (mine === request) contracts.value = result.contractCount;
        } catch (e) {
            console.warn('[partners] could not count the contracts:', e);
        }
        if (!withPortalUsers) return;
        try {
            const page = await fetchPartnerPortalUsers(partnerId.value, PORTAL_PAGE, 0);
            if (mine !== request) return;
            portalUsers.value = page.items.reduce((sum, c) => sum + c.userCount, 0);
            portalUsersPartial.value = page.totalItems > page.items.length;
        } catch (e) {
            console.warn('[partners] could not count the portal users:', e);
        }
    }

    watch(partnerId, () => void load());
    onMounted(() => void load());

    return { sites, contracts, portalUsers, portalUsersPartial, reload: load };
}
