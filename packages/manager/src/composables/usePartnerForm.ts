import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { partnerErrorKey, updatePartner, type PartnerCardData } from '../api/partners';

export interface PartnerFormState {
    name: Ref<string>;
    status: Ref<string>;
    nameMissing: ComputedRef<boolean>;
    submitting: Ref<boolean>;
    submitError: Ref<string>;
    submit: () => Promise<string | null>;
}

// Edit only; a partner is created by the wizard. The id of the saved partner is returned so the page can move on.
export function usePartnerForm(existing: PartnerCardData): PartnerFormState {
    const name = ref(existing.name);
    const status = ref(existing.status);
    const attempted = ref(false);
    const submitting = ref(false);
    const submitError = ref('');

    const nameMissing = computed(() => attempted.value && name.value.trim() === '');

    async function submit(): Promise<string | null> {
        attempted.value = true;
        submitError.value = '';
        if (name.value.trim() === '') return null;
        submitting.value = true;
        try {
            await updatePartner(existing.id, { name: name.value.trim(), status: status.value });
            return existing.id;
        } catch (e) {
            console.warn('[partners] could not save the partner:', e);
            submitError.value = partnerErrorKey(e, 'partners.form.submitFailed');
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return { name, status, nameMissing, submitting, submitError, submit };
}
