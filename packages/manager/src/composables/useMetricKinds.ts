import { computed, type ComputedRef } from 'vue';
import { metricLabel } from '../utils/salesPlanMetric';
import { isCountKpi, isPointsKpi } from '../utils/salesPlanCount';
import { isWeightKpi } from '../utils/salesPlanWeight';

interface MetricKpi {
    code: string;
    name: string;
    unit: string;
    count?: { countingUnit: string } | null;
}

export function useMetricKinds<K extends MetricKpi>(
    kpis: () => K[],
    metric: () => string | null,
): {
    metricChips: ComputedRef<{ key: string; label: string }[]>;
    activeMetric: ComputedRef<K | null>;
    countMetric: ComputedRef<boolean>;
    weightMetric: ComputedRef<boolean>;
    pointsMetric: ComputedRef<boolean>;
} {
    const metricChips = computed(() =>
        kpis().map(m => ({ key: m.code, label: metricLabel(m.code, m.name) })),
    );
    const activeMetric = computed(() => kpis().find(m => m.code === metric()) ?? null);
    return {
        metricChips,
        activeMetric,
        countMetric: computed(() => isCountKpi(activeMetric.value)),
        weightMetric: computed(() => isWeightKpi(activeMetric.value)),
        pointsMetric: computed(() => isPointsKpi(activeMetric.value)),
    };
}
