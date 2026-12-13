import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import {
    createPlanningModel,
    fetchModelKinds,
    type KindDimension,
    type PlanningModel,
    type PlanningModelKind,
} from '../api/planningModels';

export interface CreatePlanningModelForm {
    kinds: Ref<PlanningModelKind[]>;
    kindsFailed: Ref<boolean>;
    kindCode: Ref<string>;
    name: Ref<string>;
    // The dimensions the kind allows in key order, the period first.
    allowed: ComputedRef<KindDimension[]>;
    isLocked: (dimension: KindDimension) => boolean;
    isChosen: (dimension: KindDimension) => boolean;
    toggle: (dimension: KindDimension, on: boolean) => void;
    errors: ComputedRef<{ name: boolean; kind: boolean }>;
    submitting: Ref<boolean>;
    failed: Ref<boolean>;
    submit: () => Promise<PlanningModel | null>;
}

// The period and every dimension the kind requires are fixed; only the optional ones are the person's choice.
export function useCreatePlanningModel(): CreatePlanningModelForm {
    const kinds = ref<PlanningModelKind[]>([]);
    const kindsFailed = ref(false);
    const kindCode = ref('');
    const name = ref('');
    const optional = ref<string[]>([]);
    const submitting = ref(false);
    const failed = ref(false);
    const attempted = ref(false);

    onMounted(() => {
        fetchModelKinds()
            .then(list => {
                kinds.value = list;
            })
            .catch(e => {
                console.warn('[planning-models] could not load the kinds:', e);
                kindsFailed.value = true;
            });
    });

    const allowed = computed(() => {
        const dimensions = kinds.value.find(k => k.code === kindCode.value)?.dimensions ?? [];
        return [...dimensions.filter(d => d.isPeriod), ...dimensions.filter(d => !d.isPeriod)];
    });
    const isLocked = (d: KindDimension): boolean => d.required || d.isPeriod;
    const isChosen = (d: KindDimension): boolean =>
        isLocked(d) || optional.value.includes(d.dimension);
    const errors = computed(() => ({
        name: attempted.value && name.value.trim() === '',
        kind: attempted.value && kindCode.value === '',
    }));

    function toggle(d: KindDimension, on: boolean): void {
        if (isLocked(d)) return;
        optional.value = on
            ? [...optional.value, d.dimension]
            : optional.value.filter(code => code !== d.dimension);
    }

    async function submit(): Promise<PlanningModel | null> {
        attempted.value = true;
        failed.value = false;
        if (errors.value.name || errors.value.kind) return null;
        submitting.value = true;
        try {
            return await createPlanningModel(
                name.value.trim(),
                kindCode.value,
                allowed.value.filter(isChosen).map(d => ({
                    dimension: d.dimension,
                    required: isLocked(d),
                })),
            );
        } catch (e) {
            console.warn('[planning-models] could not create the model:', e);
            failed.value = true;
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return {
        kinds,
        kindsFailed,
        kindCode,
        name,
        allowed,
        isLocked,
        isChosen,
        toggle,
        errors,
        submitting,
        failed,
        submit,
    };
}
