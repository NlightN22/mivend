import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { publishSpecialTerms } from '../api/specialTerms';
import { useAuthStore } from '../stores/auth';
import { tr } from '../utils/lazyLabels';

export interface UseSpecialTermsPublish {
    allowed: ComputedRef<boolean>;
    busy: Ref<boolean>;
    error: Ref<string | null>;
    set: (published: boolean) => Promise<boolean | null>;
}

// Showing settled special terms to the named customers takes the same right as filing them.
export function useSpecialTermsPublish(id: () => string): UseSpecialTermsPublish {
    const auth = useAuthStore();
    const allowed = computed(() => auth.hasPermission('RequestDiscountGrantApproval'));
    const busy = ref(false);
    const error = ref<string | null>(null);

    async function set(published: boolean): Promise<boolean | null> {
        busy.value = true;
        error.value = null;
        try {
            return await publishSpecialTerms(id(), published);
        } catch (e) {
            console.error('[useSpecialTermsPublish]', e);
            error.value = tr('specialTerms.detail.publishFailed');
            return null;
        } finally {
            busy.value = false;
        }
    }

    return { allowed, busy, error, set };
}
