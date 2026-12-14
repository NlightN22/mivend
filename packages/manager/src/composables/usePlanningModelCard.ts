import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchPlanningModel,
    renamePlanningModel,
    setPlanningModelActive,
    setPlanningModelCompositionPolicy,
    setPlanningModelReserveAllowed,
    type PlanningModel,
} from '../api/planningModels';

export interface PlanningModelCard {
    model: Ref<PlanningModel | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    notFound: ComputedRef<boolean>;
    actionFailed: Ref<boolean>;
    reload: () => void;
    rename: (name: string) => Promise<boolean>;
    toggleActive: () => Promise<void>;
    setPolicy: (policy: string) => Promise<boolean>;
    toggleReserve: () => Promise<void>;
}

export function usePlanningModelCard(id: () => string): PlanningModelCard {
    const model = ref<PlanningModel | null>(null);
    const failed = ref(false);
    const loaded = ref(false);
    const actionFailed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { found: await fetchPlanningModel(id()) };
            } catch (e) {
                console.warn('[planning-models] could not load the model:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            if (result) {
                model.value = result.found;
                loaded.value = true;
            }
        },
    );
    const reload = (): void => void run();
    onMounted(reload);

    async function apply(change: () => Promise<PlanningModel>): Promise<boolean> {
        actionFailed.value = false;
        try {
            model.value = await change();
            return true;
        } catch (e) {
            console.warn('[planning-models] could not change the model:', e);
            actionFailed.value = true;
            return false;
        }
    }

    return {
        model,
        loading,
        failed,
        notFound: computed(() => loaded.value && model.value === null),
        actionFailed,
        reload,
        rename: name => apply(() => renamePlanningModel(id(), name)),
        setPolicy: policy => apply(() => setPlanningModelCompositionPolicy(id(), policy)),
        toggleActive: async () => {
            if (model.value) await apply(() => setPlanningModelActive(id(), !model.value!.active));
        },
        toggleReserve: async () => {
            if (model.value) {
                await apply(() =>
                    setPlanningModelReserveAllowed(id(), !model.value!.reserveAllowed),
                );
            }
        },
    };
}
