import { ref, type Ref } from 'vue';
import type { FadingOutcome } from '../api/generated/graphql';
import {
    FADING_VIEWS,
    fetchFadingCustomers,
    type FadingCounts,
    type FadingCustomer,
} from '../api/fadingCustomers';
import { buildFadingColumns } from '../components/fading/fadingColumns';
import { usePlanCoverageList, type PlanCoverageListState } from './usePlanCoverageList';

export interface FadingListState {
    list: PlanCoverageListState<FadingCustomer>;
    outcome: Ref<FadingOutcome>;
    counts: Ref<FadingCounts | null>;
    scopeCustomers: Ref<number>;
}

// One server page; the state counts and the outcome of the same answer sit beside the rows.
export function useFadingList(): FadingListState {
    const outcome = ref<FadingOutcome>('OK');
    const counts = ref<FadingCounts | null>(null);
    const scopeCustomers = ref(0);
    let latest = 0;
    const list = usePlanCoverageList<FadingCustomer>({
        urlPrefix: 'fc',
        columns: buildFadingColumns(),
        defaultSort: { field: 'gapsSinceLast', dir: 'DESC' },
        views: FADING_VIEWS,
        fetch: async (query, view) => {
            const mine = ++latest;
            const page = await fetchFadingCustomers(query, view);
            if (mine !== latest) return page;
            outcome.value = page.outcome;
            counts.value = page.outcome === 'OK' ? page.counts : null;
            scopeCustomers.value = page.scopeCustomers;
            return page;
        },
    });
    return { list, outcome, counts, scopeCustomers };
}
