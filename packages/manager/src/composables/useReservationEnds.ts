import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchReservationEnds } from '../api/reservation';

// The end dates of the page's reservations, read after the page itself; a failure only leaves them out.
export function useReservationEnds(items: Ref<Array<{ id: string }>>): Ref<Map<string, string>> {
    const ends = ref(new Map<string, string>());
    const { run } = useLatestRequest(
        () => fetchReservationEnds(items.value.map(o => o.id)).catch(() => new Map()),
        result => {
            ends.value = result;
        },
    );
    watch(items, () => void run(), { immediate: true });
    return ends;
}
