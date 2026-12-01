import { ref, watch, type Ref } from 'vue';
import { fetchAssigneeCandidates } from '../api/territories';

// Who may be responsible for a territory of the department; an out-of-order answer is dropped.
export function useAssigneeCandidates(
    departmentErpId: Ref<string>,
): Ref<Array<{ value: string; label: string }>> {
    const options = ref<Array<{ value: string; label: string }>>([]);
    let latest = 0;
    watch(
        departmentErpId,
        async id => {
            const ticket = ++latest;
            options.value = [];
            if (!id) return;
            try {
                const list = await fetchAssigneeCandidates(id);
                if (ticket === latest) options.value = list;
            } catch (e) {
                console.warn('[territories] could not load the assignee candidates:', e);
            }
        },
        { immediate: true },
    );
    return options;
}
