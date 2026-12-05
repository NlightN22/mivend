import { computed, type ComputedRef } from 'vue';
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router';

export const SALES_PLAN_TABS = ['lines', 'customers', 'products'] as const;
export type SalesPlanTab = (typeof SALES_PLAN_TABS)[number];

// The open tab lives in the URL; the revision and metric stay, a left tab's own table keys are dropped.
export function useSalesPlanTab(available: () => boolean): {
    tab: ComputedRef<SalesPlanTab>;
    select: (tab: string) => void;
} {
    const route = useRoute();
    const router = useRouter();
    const tab = computed<SalesPlanTab>(() =>
        available() ? (SALES_PLAN_TABS.find(t => t === route.query.tab) ?? 'lines') : 'lines',
    );
    function select(next: string): void {
        const query: LocationQueryRaw = {};
        for (const key of ['version', 'metric']) {
            if (route.query[key]) query[key] = route.query[key];
        }
        if (next !== 'lines') query.tab = next;
        void router.replace({ query });
    }
    return { tab, select };
}
