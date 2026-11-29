import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { createSliceSet, SLICE_DIMENSIONS, type SalesSliceDimension } from '../api/salesSlices';

export type SliceSetFieldError =
    | 'codeRequired'
    | 'codeFormat'
    | 'nameRequired'
    | 'dimensionRequired';

export interface CreateSliceSetForm {
    code: Ref<string>;
    name: Ref<string>;
    dimension: Ref<SalesSliceDimension | ''>;
    errors: ComputedRef<{
        code: SliceSetFieldError | null;
        name: SliceSetFieldError | null;
        dimension: SliceSetFieldError | null;
    }>;
    submitting: Ref<boolean>;
    failed: Ref<boolean>;
    submit: () => Promise<string | null>;
}

// A code is the stable handle of a set (the KPI form and the URL use it): lowercase letters, digits and dashes.
export const SET_CODE_PATTERN = /^[a-z0-9][a-z0-9-]{1,39}$/;

export function useCreateSliceSet(): CreateSliceSetForm {
    const code = ref('');
    const name = ref('');
    const dimension = ref<SalesSliceDimension | ''>('');
    const submitting = ref(false);
    const failed = ref(false);
    const attempted = ref(false);

    const errors = computed(() => ({
        code: !attempted.value
            ? null
            : code.value.trim() === ''
              ? ('codeRequired' as const)
              : !SET_CODE_PATTERN.test(code.value.trim())
                ? ('codeFormat' as const)
                : null,
        name: attempted.value && name.value.trim() === '' ? ('nameRequired' as const) : null,
        dimension:
            attempted.value && !SLICE_DIMENSIONS.some(d => d === dimension.value)
                ? ('dimensionRequired' as const)
                : null,
    }));

    // Resolves with the new code, or null when the form is not valid or the server refused.
    async function submit(): Promise<string | null> {
        attempted.value = true;
        failed.value = false;
        const e = errors.value;
        if (e.code || e.name || e.dimension || dimension.value === '') return null;
        submitting.value = true;
        try {
            const created = await createSliceSet(
                code.value.trim(),
                name.value.trim(),
                dimension.value,
            );
            return created.code;
        } catch (err) {
            console.warn('[slice-sets] could not create the set:', err);
            failed.value = true;
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return { code, name, dimension, errors, submitting, failed, submit };
}
