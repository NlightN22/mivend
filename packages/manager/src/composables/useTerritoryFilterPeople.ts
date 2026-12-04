import { onMounted, ref, type Ref } from 'vue';
import { fetchTerritoryFilterPeople } from '../api/territories';

type Options = Awaited<ReturnType<typeof fetchTerritoryFilterPeople>>;

// Head and assignee filter options: the persons of the territories the caller sees.
export function useTerritoryFilterPeople(): Ref<Options> {
    const people = ref<Options>({ heads: [], assignees: [] });
    onMounted(async () => {
        try {
            people.value = await fetchTerritoryFilterPeople();
        } catch (e) {
            console.warn('[territories] could not load the filter people:', e);
        }
    });
    return people;
}
