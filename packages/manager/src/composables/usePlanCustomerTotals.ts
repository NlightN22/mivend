import { ref, shallowRef, watch, type Ref, type ShallowRef } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchTotalsFor,
    type CustomerTotal,
    type TotalPeriodInput,
} from '../api/customerPlanTotals';

export type PlanPeriod = Omit<TotalPeriodInput, 'metric'>;

export interface PlanCustomerTotals {
    of: (counterpartyId: string | null) => CustomerTotal | undefined;
    failed: Ref<boolean>;
    opened: ShallowRef<CustomerTotal | null>;
    open: (counterpartyId: string | null) => void;
    close: () => void;
}

// The consolidated totals of the customers on one page of a territory plan, over the plan period.
export function usePlanCustomerTotals(
    period: () => TotalPeriodInput | null,
    ids: () => string[],
): PlanCustomerTotals {
    const rows = shallowRef(new Map<string, CustomerTotal>());
    const failed = ref(false);
    const opened = shallowRef<CustomerTotal | null>(null);
    const { run } = useLatestRequest(
        async () => {
            const at = period();
            const wanted = ids();
            if (!at || wanted.length === 0) return [];
            try {
                return await fetchTotalsFor(at, wanted);
            } catch (e) {
                console.warn('[sales-plans] could not load the customer totals:', e);
                return null;
            }
        },
        loaded => {
            failed.value = loaded === null;
            rows.value = new Map((loaded ?? []).map(row => [row.counterpartyId, row]));
        },
    );
    watch(
        () => JSON.stringify([period(), ids()]),
        () => {
            rows.value = new Map();
            void run();
        },
        { immediate: true },
    );
    const of = (id: string | null): CustomerTotal | undefined =>
        id ? rows.value.get(id) : undefined;
    return {
        of,
        failed,
        opened,
        open: id => {
            opened.value = of(id) ?? null;
        },
        close: () => {
            opened.value = null;
        },
    };
}
