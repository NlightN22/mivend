import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchPartnerTerms, type PartnerTermsData } from '../api/partnerTerms';

const EMPTY: PartnerTermsData = {
    scope: { ids: [], names: [], partial: false },
    terms: [],
    termsTotal: 0,
    activities: [],
    activitiesPartial: false,
};

export function usePartnerTerms(partnerId: Ref<string>) {
    const data = shallowRef<PartnerTermsData>(EMPTY);
    const failed = ref(false);
    const { loading, run } = useLatestRequest(
        async (id: string): Promise<PartnerTermsData | null> => {
            try {
                return await fetchPartnerTerms(id);
            } catch (e) {
                console.warn('[partners] could not load the special terms block:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            data.value = result ?? EMPTY;
        },
    );
    const reload = (): void => void run(partnerId.value);
    watch(partnerId, reload, { immediate: true });
    return { data: computed(() => data.value), loading, failed, reload };
}
