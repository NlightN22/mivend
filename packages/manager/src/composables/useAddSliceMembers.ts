import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { useDebouncedSearch } from './useDebouncedSearch';
import {
    addSliceMembers,
    searchSliceSubjects,
    type MemberDimension,
    type SubjectOption,
} from '../api/salesSlices';
import { monthStart } from '../utils/salesMonths';

export const MAX_NEW_MEMBERS = 500;

export interface AddSliceMembers {
    term: Ref<string>;
    matches: Ref<SubjectOption[]>;
    searching: Ref<boolean>;
    picked: Ref<SubjectOption[]>;
    pickedError: ComputedRef<'none' | 'tooMany' | null>;
    submitting: Ref<boolean>;
    failed: Ref<boolean>;
    pick: (option: SubjectOption) => void;
    unpick: (subjectId: string) => void;
    submit: () => Promise<boolean>;
}

// Adds members of one dimension to the set from the current month, open-ended; the picker is searched on the server.
export function useAddSliceMembers(
    setId: () => string,
    dimension: () => MemberDimension,
): AddSliceMembers {
    const {
        term,
        results: matches,
        loading: searching,
    } = useDebouncedSearch(
        (value: string) => searchSliceSubjects(dimension(), value),
        [] as SubjectOption[],
    );
    const picked = ref<SubjectOption[]>([]);
    const submitting = ref(false);
    const failed = ref(false);
    const attempted = ref(false);

    const pickedError = computed(() =>
        !attempted.value
            ? null
            : picked.value.length === 0
              ? ('none' as const)
              : picked.value.length > MAX_NEW_MEMBERS
                ? ('tooMany' as const)
                : null,
    );

    function pick(option: SubjectOption): void {
        if (!picked.value.some(p => p.subjectId === option.subjectId)) {
            picked.value = [...picked.value, option];
        }
        term.value = '';
    }

    async function submit(): Promise<boolean> {
        attempted.value = true;
        failed.value = false;
        if (picked.value.length === 0 || picked.value.length > MAX_NEW_MEMBERS) return false;
        submitting.value = true;
        try {
            await addSliceMembers(
                setId(),
                picked.value.map(p => ({
                    subjectId: p.subjectId,
                    validFrom: monthStart(new Date().toISOString().slice(0, 7)),
                    validTo: null,
                })),
            );
            picked.value = [];
            attempted.value = false;
            return true;
        } catch (e) {
            console.warn('[slice-sets] could not add the members:', e);
            failed.value = true;
            return false;
        } finally {
            submitting.value = false;
        }
    }

    return {
        term,
        matches,
        searching,
        picked,
        pickedError,
        submitting,
        failed,
        pick,
        unpick: id => {
            picked.value = picked.value.filter(p => p.subjectId !== id);
        },
        submit,
    };
}
