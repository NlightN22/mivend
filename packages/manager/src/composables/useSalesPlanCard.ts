import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLatestRequest } from '@mivend/ui-kit';
import { AdminApiError } from '../api/client';
import { useCompositionRefresh, type PendingDrop } from './useCompositionRefresh';
import { fetchVersionKpis, type VersionKpi } from '../api/salesPlanKpis';
import {
    cancelSalesPlanDraft,
    fetchSalesPlanCard,
    reviseSalesPlan,
    submitSalesPlanPart,
    submitSalesPlanVersion,
    type SalesPlanCard,
    type SalesPlanVersion,
} from '../api/salesPlans';
import { salesPlanOverlap, type SalesPlanOverlap } from './salesPlanOverlap';

export interface SalesPlanCardState {
    card: Ref<SalesPlanCard | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => void;
    version: ComputedRef<SalesPlanVersion | null>;
    kpis: Ref<VersionKpi[]>;
    kpisFailed: Ref<boolean>;
    metric: ComputedRef<string | null>;
    selectVersion: (id: string) => void;
    selectMetric: (code: string) => void;
    busy: Ref<boolean>;
    actionError: Ref<boolean>;
    actionErrorCode: Ref<string | null>;
    actionOverlap: Ref<SalesPlanOverlap | null>;
    revise: (justification: string) => Promise<void>;
    submit: (acknowledgedRangeChanges?: string[]) => Promise<void>;
    submitPart: (anchorLineId: string, acknowledgedRangeChanges?: string[]) => Promise<void>;
    withdraw: () => Promise<void>;
    refreshComposition: (confirmDrop?: string) => Promise<void>;
    pendingDrop: Ref<PendingDrop | null>;
    dismissDrop: () => void;
}

// The opened revision and metric live in the URL, so a link shows the same table.
export function useSalesPlanCard(planId: Ref<string>): SalesPlanCardState {
    const route = useRoute();
    const router = useRouter();
    const card = ref<SalesPlanCard | null>(null);
    const failed = ref(false);
    const busy = ref(false);
    const actionError = ref(false);
    const actionErrorCode = ref<string | null>(null);
    const actionOverlap = ref<SalesPlanOverlap | null>(null);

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
    // The metric tabs are the KPIs the opened revision froze, not today's definitions.
    const kpis = ref<VersionKpi[]>([]);
    const kpisFailed = ref(false);
    const { run: runKpis } = useLatestRequest(
        async () => {
            const id = version.value?.id;
            if (!id) return [];
            try {
                return await fetchVersionKpis(id);
            } catch (e) {
                console.warn('[sales-plans] could not load the KPIs of the revision:', e);
                return null;
            }
        },
        result => {
            kpisFailed.value = result === null;
            kpis.value = result ?? [];
        },
    );
    watch(
        () => version.value?.id,
        () => void runKpis(),
        { immediate: true },
    );
    const metric = computed(() => {
        const chosen = queryValue('metric');
        return kpis.value.find(m => m.code === chosen)?.code ?? kpis.value[0]?.code ?? null;
    });
    const setQuery = (key: string, value: string): void => {
        void router.replace({ query: { ...route.query, [key]: value } });
    };

    const composition = useCompositionRefresh();
    watch(() => version.value?.id, composition.dismiss);

    // A failed action leaves the page as it was and shows one retryable message.
    async function act(call: () => Promise<unknown>): Promise<void> {
        busy.value = true;
        actionError.value = false;
        actionErrorCode.value = null;
        actionOverlap.value = null;
        try {
            await call();
            await run();
        } catch (e) {
            console.warn('[sales-plans] the action failed:', e);
            actionOverlap.value = salesPlanOverlap(e);
            actionError.value = actionOverlap.value === null;
            actionErrorCode.value = e instanceof AdminApiError ? (e.code ?? null) : null;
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
        kpis,
        kpisFailed,
        metric,
        selectVersion: id => setQuery('version', id),
        selectMetric: code => setQuery('metric', code),
        busy,
        actionError,
        actionErrorCode,
        actionOverlap,
        revise: justification =>
            act(async () => {
                const created = await reviseSalesPlan(planId.value, justification);
                setQuery('version', created.id);
            }),
        submit: (acknowledged = []) =>
            act(() => submitSalesPlanVersion(version.value?.id ?? '', acknowledged)),
        submitPart: (anchorLineId, acknowledged = []) =>
            act(() => submitSalesPlanPart(anchorLineId, acknowledged)),
        withdraw: () => act(() => cancelSalesPlanDraft(version.value?.id ?? '')),
        refreshComposition: confirmDrop =>
            act(() => composition.refresh(version.value?.id ?? '', confirmDrop)),
        pendingDrop: composition.pending,
        dismissDrop: composition.dismiss,
    };
}
