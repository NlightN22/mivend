import { ref, shallowRef, watch, type Ref, type ShallowRef } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchTotalsFor, type PartnerTotal, type TotalPeriodInput } from '../api/partnerPlanTotals';

export type PlanPeriod = Omit<TotalPeriodInput, 'metric'>;

export interface PlanPartnerTotals {
    of: (partnerId: string | null) => PartnerTotal | undefined;
    failed: Ref<boolean>;
    opened: ShallowRef<PartnerTotal | null>;
    open: (partnerId: string | null) => void;
    close: () => void;
}

// The consolidated totals of the partners on one page of a territory plan, over the plan period.
export function usePlanPartnerTotals(
    period: () => TotalPeriodInput | null,
    ids: () => string[],
): PlanPartnerTotals {
    const rows = shallowRef(new Map<string, PartnerTotal>());
    const failed = ref(false);
    const opened = shallowRef<PartnerTotal | null>(null);
    const { run } = useLatestRequest(
        async () => {
            const at = period();
            const wanted = ids();
            if (!at || wanted.length === 0) return [];
            try {
                return await fetchTotalsFor(at, wanted);
            } catch (e) {
                console.warn('[sales-plans] could not load the partner totals:', e);
                return null;
            }
        },
        loaded => {
            failed.value = loaded === null;
            rows.value = new Map((loaded ?? []).map(row => [row.partnerId, row]));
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
    const of = (id: string | null): PartnerTotal | undefined =>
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
