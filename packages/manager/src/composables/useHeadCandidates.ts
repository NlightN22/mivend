import { onMounted, ref, type Ref } from 'vue';
import { fetchHeadCandidates } from '../api/territories';

// Who may head a territory: the caller's reporting team, as the server accepts it.
export function useHeadCandidates(): Ref<Array<{ value: string; label: string }>> {
    const options = ref<Array<{ value: string; label: string }>>([]);
    onMounted(async () => {
        try {
            options.value = await fetchHeadCandidates();
        } catch (e) {
            console.warn('[territories] could not load the head candidates:', e);
        }
    });
    return options;
}
