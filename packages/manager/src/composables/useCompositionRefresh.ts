import { ref, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import { refreshSalesPlanComposition } from '../api/salesPlans';

export interface DroppedPlanLine {
    kind: string;
    subjectId: string;
    subjectName: string | null;
    metric: string;
    targetAmount: number;
    proposalAmount: number | null;
    amount: number;
}

export interface PendingDrop {
    versionId: string;
    confirmation: string;
    total: number;
    lines: DroppedPlanLine[];
}

export interface CompositionRefresh {
    // What the server refused to drop without a confirmation; null when nothing waits.
    pending: Ref<PendingDrop | null>;
    refresh: (versionId: string, confirmDrop?: string) => Promise<void>;
    dismiss: () => void;
}

export function useCompositionRefresh(): CompositionRefresh {
    const pending = ref<PendingDrop | null>(null);

    async function refresh(versionId: string, confirmDrop?: string): Promise<void> {
        pending.value = null;
        try {
            await refreshSalesPlanComposition(versionId, confirmDrop ?? null);
        } catch (e) {
            if (!(e instanceof AdminApiError) || e.code !== 'COMPOSITION_DROPS_LINES') throw e;
            const details = e.extensions as unknown as Omit<PendingDrop, 'versionId' | 'lines'> & {
                dropped: DroppedPlanLine[];
            };
            pending.value = {
                versionId,
                confirmation: details.confirmation,
                total: details.total,
                lines: details.dropped,
            };
        }
    }

    return {
        pending,
        refresh,
        dismiss: () => {
            pending.value = null;
        },
    };
}
