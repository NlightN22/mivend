import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchPlanningModels,
    setPlanningModelActive,
    type PlanningModel,
} from '../api/planningModels';

export type ModelView = 'all' | 'active' | 'inactive';

export interface PlanningModelList {
    visible: ComputedRef<PlanningModel[]>;
    counts: ComputedRef<Record<ModelView, number>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    search: Ref<string>;
    view: Ref<ModelView>;
    actionFailed: Ref<boolean>;
    reload: () => void;
    toggleActive: (model: PlanningModel) => Promise<void>;
}

// Models are a small dictionary: one bounded read, the chips and the name search narrow it in the client.
export function usePlanningModelList(): PlanningModelList {
    const items = ref<PlanningModel[]>([]);
    const failed = ref(false);
    const search = ref('');
    const view = ref<ModelView>('all');
    const actionFailed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchPlanningModels();
            } catch (e) {
                console.warn('[planning-models] could not load the models:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result ?? [];
        },
    );
    const reload = (): void => void run();
    onMounted(reload);

    const counts = computed(() => ({
        all: items.value.length,
        active: items.value.filter(m => m.active).length,
        inactive: items.value.filter(m => !m.active).length,
    }));
    const visible = computed(() => {
        const needle = search.value.trim().toLowerCase();
        return items.value.filter(
            m =>
                (view.value === 'all' || m.active === (view.value === 'active')) &&
                (!needle || m.name.toLowerCase().includes(needle)),
        );
    });

    async function toggleActive(model: PlanningModel): Promise<void> {
        actionFailed.value = false;
        try {
            await setPlanningModelActive(model.id, !model.active);
            reload();
        } catch (e) {
            console.warn('[planning-models] could not change the model:', e);
            actionFailed.value = true;
        }
    }

    return { visible, counts, loading, failed, search, view, actionFailed, reload, toggleActive };
}
