import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { fetchPriceTypeOptions } from '../api/branchSettings';
import {
    createPartner,
    fetchResponsibleCandidates,
    partnerErrorKey,
    updatePartner,
    type PartnerCardData,
} from '../api/partners';

export interface PickedCounterparty {
    id: string;
    shortName: string;
    inn?: string | null;
}

export interface PartnerFormState {
    name: Ref<string>;
    responsibleId: Ref<string>;
    segment: Ref<string>;
    relationshipType: Ref<string>;
    defaultPriceType: Ref<string>;
    counterparty: Ref<PickedCounterparty | null>;
    counterpartyMissing: ComputedRef<boolean>;
    pickCounterparty: (c: PickedCounterparty) => void;
    people: Ref<Array<{ value: string; label: string }>>;
    priceTypes: Ref<Array<{ value: string; label: string }>>;
    nameMissing: ComputedRef<boolean>;
    submitting: Ref<boolean>;
    submitError: Ref<string>;
    submit: () => Promise<string | null>;
}

// One form for create and edit; the id of the saved partner is returned so the page can move on.
export function usePartnerForm(existing: PartnerCardData | null): PartnerFormState {
    const own = useAuthStore().administrator;
    const name = ref(existing?.name ?? '');
    const responsibleId = ref(existing?.responsibleAdministratorId ?? own?.id ?? '');
    const segment = ref(existing?.segment ?? '');
    const relationshipType = ref(existing?.relationshipType ?? '');
    const defaultPriceType = ref(existing?.defaultPriceType ?? '');
    const counterparty = ref<PickedCounterparty | null>(null);
    const people = ref<Array<{ value: string; label: string }>>([]);
    const priceTypes = ref<Array<{ value: string; label: string }>>([]);
    const attempted = ref(false);
    const submitting = ref(false);
    const submitError = ref('');

    onMounted(() => {
        fetchResponsibleCandidates()
            .then(list => {
                people.value = list;
            })
            .catch(e => console.warn('[partners] could not load the managers:', e));
        fetchPriceTypeOptions()
            .then(list => {
                priceTypes.value = list.map(p => ({ value: p.code, label: p.name }));
            })
            .catch(e => console.warn('[partners] could not load the price types:', e));
    });

    const counterpartyMissing = computed(
        () => attempted.value && !existing && counterparty.value === null,
    );

    function pickCounterparty(picked: PickedCounterparty): void {
        const previous = counterparty.value?.shortName;
        if (name.value.trim() === '' || name.value === previous) name.value = picked.shortName;
        counterparty.value = picked;
    }

    const nameMissing = computed(() => attempted.value && name.value.trim() === '');

    async function submit(): Promise<string | null> {
        attempted.value = true;
        submitError.value = '';
        if (name.value.trim() === '' || (!existing && !counterparty.value)) return null;
        submitting.value = true;
        const input = {
            name: name.value.trim(),
            responsibleAdministratorId: responsibleId.value || undefined,
            segment: segment.value.trim() || null,
            relationshipType: relationshipType.value.trim() || null,
            defaultPriceType: defaultPriceType.value || null,
        };
        try {
            if (existing) {
                await updatePartner(existing.id, input);
                return existing.id;
            }
            return await createPartner({ ...input, counterpartyId: counterparty.value?.id ?? '' });
        } catch (e) {
            console.warn('[partners] could not save the partner:', e);
            submitError.value = partnerErrorKey(e, 'partners.form.submitFailed');
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return {
        name,
        responsibleId,
        segment,
        relationshipType,
        defaultPriceType,
        counterparty,
        counterpartyMissing,
        pickCounterparty,
        people,
        priceTypes,
        nameMissing,
        submitting,
        submitError,
        submit,
    };
}
