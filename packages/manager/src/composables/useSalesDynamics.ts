import { computed, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    DYNAMICS_MONTHS,
    fetchSalesDynamics,
    type SalesDynamicsCard,
    type SalesDynamicsSubject,
} from '../api/salesDynamics';

// The panel never waits longer than this: a late answer is the unavailable notice, not an endless skeleton.
export const SALES_DYNAMICS_WAIT_MS = 15_000;

function withDeadline<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error('sales dynamics timeout')),
            SALES_DYNAMICS_WAIT_MS,
        );
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function useSalesDynamics(
    subject: SalesDynamicsSubject,
    id: Ref<string>,
    brandNames: Ref<string[]>,
): { card: Ref<SalesDynamicsCard | null>; loading: Ref<boolean>; failed: Ref<boolean> } {
    const card = ref<SalesDynamicsCard | null>(null);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await withDeadline(fetchSalesDynamics(subject, id.value, brandNames.value));
            } catch {
                return null;
            }
        },
        result => {
            card.value = result;
            failed.value = result === null;
        },
    );
    watch([id, brandNames], () => void run(), { immediate: true, deep: true });
    return { card, loading, failed };
}

// The card's view state: the shown period is a display choice (the read always covers 24 months), the brands refetch.
export function useSalesDynamicsView(
    subject: SalesDynamicsSubject,
    id: Ref<string>,
): {
    card: Ref<SalesDynamicsCard | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    period: Ref<number>;
    brandIds: Ref<string[]>;
    brandNames: Ref<Record<string, string>>;
} {
    const period = ref(DYNAMICS_MONTHS);
    const brandIds = ref<string[]>([]);
    const brandNames = ref<Record<string, string>>({});
    const chosen = computed(() => brandIds.value.map(b => brandNames.value[b] ?? b));
    return { ...useSalesDynamics(subject, id, chosen), period, brandIds, brandNames };
}
