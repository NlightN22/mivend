import { onMounted, ref, type Ref } from 'vue';
import { fetchSalesChannels } from '../api/salesChannels';

// null while loading or when the directory could not be read: the pages then show nothing extra.
export function useHasActiveChannel(): Ref<boolean | null> {
    const has = ref<boolean | null>(null);
    onMounted(async () => {
        try {
            has.value = (await fetchSalesChannels({ activeOnly: true })).length > 0;
        } catch {
            has.value = null;
        }
    });
    return has;
}
