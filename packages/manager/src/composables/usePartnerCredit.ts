import { onMounted, ref, type Ref } from 'vue';
import { fetchPartnerCredit, type PartnerCreditFigures } from '../api/partners';

export function usePartnerCredit(partnerId: Ref<string>): {
    figures: Ref<PartnerCreditFigures | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
} {
    const figures = ref<PartnerCreditFigures | null>(null);
    const loading = ref(true);
    const failed = ref(false);

    async function load(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            figures.value = await fetchPartnerCredit(partnerId.value);
        } catch (e) {
            console.warn('[partners] could not load the partner credit:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }
    onMounted(load);

    return { figures, loading, failed, load };
}
