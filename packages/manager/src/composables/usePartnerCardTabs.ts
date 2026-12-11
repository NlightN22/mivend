import { computed, type ComputedRef } from 'vue';
import { useRoute, type RouteLocationRaw } from 'vue-router';
import { partnerTabFromQuery, visiblePartnerTabs, type PartnerTab } from '../api/partnerCardTabs';

export function usePartnerCardTabs(has: (permission: string) => boolean): {
    tabs: ComputedRef<PartnerTab[]>;
    active: ComputedRef<PartnerTab>;
    linkFor: (tab: PartnerTab) => RouteLocationRaw;
} {
    const route = useRoute();
    const tabs = computed(() => visiblePartnerTabs(has));
    const active = computed(() => partnerTabFromQuery(route.query.tab, tabs.value));
    function linkFor(tab: PartnerTab): RouteLocationRaw {
        return { path: route.path, query: tab === 'overview' ? {} : { tab } };
    }
    return { tabs, active, linkFor };
}
