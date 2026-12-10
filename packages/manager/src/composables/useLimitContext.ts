import { onMounted, ref, type Ref } from 'vue';
import { fetchLimitContext, type LimitContextView } from '../api/contractLimitContext';

export interface LimitContextState {
    context: Ref<LimitContextView | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
}

export function useLimitContext(contractId: string): LimitContextState {
    const context = ref<LimitContextView | null>(null);
    const loading = ref(true);
    const failed = ref(false);
    onMounted(async () => {
        try {
            context.value = await fetchLimitContext(contractId);
        } catch (e) {
            console.warn('[contract] could not load the client picture:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    });
    return { context, loading, failed };
}
