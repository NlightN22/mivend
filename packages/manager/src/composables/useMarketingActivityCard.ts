import { computed, onMounted, ref, watch, type Ref } from 'vue';
import { fetchCounterpartyParties, type PartnerRef } from '../api/counterpartyParties';
import { fetchFacets } from '../api/discounts';
import { fetchMarketingActivity, type MarketingActivityDetail } from '../api/marketing';
import { filledSections } from '../utils/marketingCardSections';

export function useMarketingActivityCard(id: Ref<string>, namesClients: Ref<boolean>) {
    const activity = ref<MarketingActivityDetail | null>(null);
    const audience = ref<Array<{ id: string; name: string; partner: PartnerRef | null }>>([]);
    const groupName = ref('');
    const loading = ref(true);
    const failed = ref(false);
    const filled = computed(() => (activity.value ? filledSections(activity.value) : null));

    async function load(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            activity.value = await fetchMarketingActivity(id.value);
            const found = activity.value;
            if (!found) return;
            const ids = found.counterpartyIds ?? [];
            const [parties, facets] = await Promise.allSettled([
                namesClients.value ? fetchCounterpartyParties(ids) : Promise.resolve(new Map()),
                fetchFacets(),
            ]);
            audience.value = (namesClients.value ? ids : []).map(i => {
                const party = parties.status === 'fulfilled' ? parties.value.get(i) : undefined;
                return { id: i, name: party?.name ?? i, partner: party?.partner ?? null };
            });
            const values = facets.status === 'fulfilled' ? facets.value.flatMap(f => f.values) : [];
            groupName.value =
                values.find(v => v.code === found.productGroup)?.name ?? found.productGroup ?? '';
        } catch (e) {
            console.warn('[marketing] could not load the activity:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    watch(id, load);
    onMounted(load);

    return { activity, audience, groupName, loading, failed, filled, load };
}
