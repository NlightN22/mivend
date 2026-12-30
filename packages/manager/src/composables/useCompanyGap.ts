import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchCompanyGap, type CompanyGap } from '../api/salesPlanGap';

// The company plan against the plans of the departments for a month; null when the caller may not see it.
export function useCompanyGap(month: () => string | null): {
    gap: Ref<CompanyGap | null>;
    failed: Ref<boolean>;
} {
    const gap = ref<CompanyGap | null>(null);
    const failed = ref(false);
    const { run } = useLatestRequest(
        async () => {
            const value = month();
            if (!value) return { ok: true as const, data: null };
            try {
                return { ok: true as const, data: await fetchCompanyGap(value) };
            } catch (e) {
                console.warn('[plan-totals] could not load the company gap:', e);
                return { ok: false as const, data: null };
            }
        },
        result => {
            gap.value = result.data;
            failed.value = !result.ok;
        },
    );
    watch(
        month,
        () => {
            gap.value = null;
            void run();
        },
        { immediate: true },
    );
    return { gap, failed };
}
