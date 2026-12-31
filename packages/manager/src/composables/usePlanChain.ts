import { computed, type ComputedRef } from 'vue';
import type { PlanPeriod } from './usePlanPartnerTotals';
import type { useSalesPlanCard } from './useSalesPlanCard';
import { useAuthStore } from '../stores/auth';
import { usePinnedAmounts } from './usePinnedAmount';

interface ChainPlan {
    territoryId?: string | null;
    departmentErpId?: string | null;
    modelKindCode?: string | null;
    periodStart: string;
}

// A company plan assigns parts to territory heads; a territory plan carries the assigned amount pinned.
export function usePlanChain(
    plan: () => ChainPlan | undefined,
    metric: () => string | null,
): { isCompanyPlan: ComputedRef<boolean>; pinnedAmount: ComputedRef<number | null> } {
    const pins = usePinnedAmounts(
        () => plan()?.territoryId ?? null,
        () => plan()?.periodStart ?? null,
    );
    const isCompanyPlan = computed(() => {
        const p = plan();
        return !!p && !p.territoryId && !p.departmentErpId && p.modelKindCode !== 'distribution';
    });
    const pinnedAmount = computed(() => {
        const code = metric();
        return code ? (pins.value[code] ?? null) : null;
    });
    return { isCompanyPlan, pinnedAmount };
}

export function usePlanTotalPeriod(
    plan: () => { periodStart: string; periodEnd: string } | undefined,
    basis: () => PlanPeriod['basis'] | undefined,
    allowed: () => boolean,
): ComputedRef<PlanPeriod | null> {
    return computed(() => {
        const p = plan();
        const b = basis();
        if (!p || !b || !allowed()) return null;
        return { from: p.periodStart.slice(0, 10), to: p.periodEnd.slice(0, 10), basis: b };
    });
}

type CardState = ReturnType<typeof useSalesPlanCard>;

// Card flags: the cycle-window context of a territory plan, who may write lines, and the latest revision.
export function usePlanCardFlags(state: CardState): {
    cycle: ComputedRef<{ territoryId: string; planMonth: string; draft: boolean } | null>;
    canWrite: ComputedRef<boolean>;
    onLatest: ComputedRef<boolean>;
} {
    const auth = useAuthStore();
    const draft = computed(() => state.version.value?.status === 'draft');
    const cycle = computed(() => {
        const plan = state.card.value?.plan;
        if (!plan?.territoryId) return null;
        const planMonth = plan.periodStart.slice(0, 7) + '-01';
        return { territoryId: String(plan.territoryId), planMonth, draft: draft.value };
    });
    const canWrite = computed(
        () =>
            state.card.value?.plan.canEditLines === true &&
            auth.hasPermission('EditSalesPlans') &&
            draft.value,
    );
    const onLatest = computed(
        () => state.version.value?.id === state.card.value?.plan.latestVersion.id,
    );
    return { cycle, canWrite, onLatest };
}
