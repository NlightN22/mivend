import { computed, ref, type ComputedRef, type Ref } from 'vue';
import type { SalesPlanLine } from '../api/salesPlans';
import { subjectLabel } from '../utils/salesPlanSubjectLabel';

// A caller who sees one non-department top line is looking at a part of the plan.
export function usePlanPart(): {
    topLines: Ref<SalesPlanLine[]>;
    part: ComputedRef<{ kind: string; name: string } | null>;
} {
    const topLines = ref<SalesPlanLine[]>([]);
    const part = computed(() => {
        const only = topLines.value.length === 1 ? topLines.value[0] : null;
        return only && only.kind !== 'department'
            ? { kind: only.kind, name: subjectLabel(only) }
            : null;
    });
    return { topLines, part };
}
