import { onMounted, ref, type Ref } from 'vue';
import { fetchAssigneeCandidates } from '../api/territories';

// Who may be responsible for a territory: the holders of the assignee right in the caller's team.
export function useAssigneeCandidates(): Ref<Array<{ value: string; label: string }>> {
    const options = ref<Array<{ value: string; label: string }>>([]);
    onMounted(async () => {
        try {
            options.value = await fetchAssigneeCandidates();
        } catch (e) {
            console.warn('[territories] could not load the assignee candidates:', e);
        }
    });
    return options;
}
