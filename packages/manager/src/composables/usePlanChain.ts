import { computed, type ComputedRef } from 'vue';
import type { PlanPeriod } from './usePlanPartnerTotals';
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
