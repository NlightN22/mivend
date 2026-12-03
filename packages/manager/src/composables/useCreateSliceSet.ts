import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { createSliceSet, SLICE_DIMENSIONS, type SalesSliceDimension } from '../api/salesSlices';

export type SliceSetFieldError = 'nameRequired' | 'dimensionRequired';

export interface CreateSliceSetForm {
    name: Ref<string>;
    dimension: Ref<SalesSliceDimension | ''>;
    errors: ComputedRef<{
        name: SliceSetFieldError | null;
        dimension: SliceSetFieldError | null;
    }>;
    submitting: Ref<boolean>;
    failed: Ref<boolean>;
    submit: () => Promise<string | null>;
}

export function useCreateSliceSet(): CreateSliceSetForm {
    const name = ref('');
    const dimension = ref<SalesSliceDimension | ''>('');
    const submitting = ref(false);
    const failed = ref(false);
    const attempted = ref(false);

    const errors = computed(() => ({
        name: attempted.value && name.value.trim() === '' ? ('nameRequired' as const) : null,
        dimension:
            attempted.value && !SLICE_DIMENSIONS.some(d => d === dimension.value)
                ? ('dimensionRequired' as const)
                : null,
    }));

    // The code is generated from the name; resolves with it, or null when the form is not valid or the server refused.
    async function submit(): Promise<string | null> {
        attempted.value = true;
        failed.value = false;
        const e = errors.value;
        if (e.name || e.dimension || dimension.value === '') return null;
        submitting.value = true;
        try {
            const created = await createSliceSet(name.value.trim(), dimension.value);
            return created.code;
        } catch (err) {
            console.warn('[slice-sets] could not create the set:', err);
            failed.value = true;
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return { name, dimension, errors, submitting, failed, submit };
}
