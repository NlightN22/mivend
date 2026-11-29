import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    cancelSalesPlanDraft,
    fetchSalesPlanCard,
    reviseSalesPlan,
    submitSalesPlanVersion,
    type SalesPlanCard,
    type SalesPlanVersion,
} from '../api/salesPlans';

export interface SalesPlanCardState {
    card: Ref<SalesPlanCard | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    version: ComputedRef<SalesPlanVersion | null>;
    metric: ComputedRef<string | null>;
    selectVersion: (id: string) => void;
    selectMetric: (code: string) => void;
    busy: Ref<boolean>;
    actionError: Ref<boolean>;
    revise: (justification: string) => Promise<void>;
    submit: () => Promise<void>;
    withdraw: () => Promise<void>;
}

// The opened revision and metric live in the URL, so a link shows the same table.
export function useSalesPlanCard(planId: Ref<string>): SalesPlanCardState {
    const route = useRoute();
    const router = useRouter();
    const card = ref<SalesPlanCard | null>(null);
    const failed = ref(false);
    const busy = ref(false);
    const actionError = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { card: await fetchSalesPlanCard(planId.value) };
            } catch (e) {
                console.warn('[sales-plans] could not load the plan:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            card.value = result?.card ?? null;
        },
    );
    const reload = (): void => void run();
    watch(planId, reload, { immediate: true });

    const queryValue = (key: string): string | null => {
        const raw = route.query[key];
        return typeof raw === 'string' && raw ? raw : null;
    };
    const version = computed<SalesPlanVersion | null>(() => {
        const versions = card.value?.versions ?? [];
        const chosen = queryValue('version');
        return (
            versions.find(v => v.id === chosen) ??
            versions.find(v => v.id === card.value?.plan.latestVersion.id) ??
            null
        );
    });
    const metric = computed(() => {
        const metrics = card.value?.metrics ?? [];
        const chosen = queryValue('metric');
        return metrics.find(m => m.code === chosen)?.code ?? metrics[0]?.code ?? null;
    });
    const setQuery = (key: string, value: string): void => {
        void router.replace({ query: { ...route.query, [key]: value } });
    };

    // A failed action leaves the page as it was and shows one retryable message.
    async function act(call: () => Promise<unknown>): Promise<void> {
        busy.value = true;
        actionError.value = false;
        try {
            await call();
            await run();
        } catch (e) {
            console.warn('[sales-plans] the action failed:', e);
            actionError.value = true;
        } finally {
            busy.value = false;
        }
    }

    return {
        card,
        loading,
        failed,
        reload,
        version,
        metric,
        selectVersion: id => setQuery('version', id),
        selectMetric: code => setQuery('metric', code),
        busy,
        actionError,
        revise: justification =>
            act(async () => {
                const created = await reviseSalesPlan(planId.value, justification);
                setQuery('version', created.id);
            }),
        submit: () => act(() => submitSalesPlanVersion(version.value?.id ?? '')),
        withdraw: () => act(() => cancelSalesPlanDraft(version.value?.id ?? '')),
    };
}
