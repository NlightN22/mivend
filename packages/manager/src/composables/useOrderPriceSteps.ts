import { computed, watch, type ComputedRef } from 'vue';
import type { OrderDetail } from '../api/orderDetail';
import type { AppliedBenefit } from '../api/orderBenefits';
import { summarizeOrderPrice, type SummaryGap } from '../utils/orderPriceSummary';
import type { PriceSteps } from '../utils/orderTotalRows';
import type { TraceStep } from '../utils/priceTraceView';
import { useOrderLineTrace } from './useOrderLineTrace';

const STEP_OF_SOURCE: Record<string, TraceStep> = {
    personal: 'special-terms',
    marketing: 'marketing',
    promo: 'marketing',
    volume: 'operative',
};

export function benefitSources(applied: AppliedBenefit[]): PriceSteps['sources'] {
    const names = new Map<TraceStep, Set<string>>();
    for (const item of applied) {
        const step = STEP_OF_SOURCE[item.sourceKind];
        const name = item.sourceTitle || (item.sourceNumber ? `№ ${item.sourceNumber}` : '');
        if (step && name) names.set(step, (names.get(step) ?? new Set()).add(name));
    }
    return Object.fromEntries([...names].map(([step, set]) => [step, [...set].join(', ')]));
}

export interface OrderPriceSteps {
    steps: ComputedRef<PriceSteps | null>;
    gaps: ComputedRef<SummaryGap[]>;
    failed: ComputedRef<boolean>;
}

export function useOrderPriceSteps(
    orderId: () => string,
    order: () => OrderDetail | null,
    applied: () => AppliedBenefit[],
    allowed: () => boolean,
): OrderPriceSteps {
    // One read covers every line of the order; a reload of the order reads again.
    const traces = useOrderLineTrace(orderId);
    watch(
        () => [order()?.lines, allowed()] as const,
        ([lines, ok]) => {
            if (lines && ok) void traces.load();
        },
        { immediate: true },
    );
    const summary = computed(() => {
        const current = order();
        if (!current || !allowed() || traces.failed.value || !traces.byLine.value.size) return null;
        return summarizeOrderPrice(current.lines, traces.byLine.value, current.subTotalWithTax);
    });
    return {
        steps: computed(() =>
            summary.value ? { summary: summary.value, sources: benefitSources(applied()) } : null,
        ),
        gaps: computed(() => summary.value?.gaps ?? []),
        failed: computed(() => allowed() && traces.failed.value),
    };
}
