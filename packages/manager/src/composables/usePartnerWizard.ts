import { computed, nextTick, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { createPartner, fetchResponsibleCandidates, partnerErrorKey } from '../api/partners';
import {
    fetchCounterpartySites,
    fetchPartnerCandidate,
    type PartnerCandidate,
} from '../api/partnerCandidates';
import type { PartnerSiteItem } from '../api/partnerSites';
import {
    errorsOf,
    firstError,
    stepBlocker,
    warningsOf,
    wizardIssues,
    type WizardField,
    type WizardIssue,
    type WizardStepKey,
} from './partnerWizardRules';

export interface PartnerWizardState {
    step: Ref<WizardStepKey>;
    counterparty: Ref<PartnerCandidate | null>;
    ownSites: Ref<PartnerSiteItem[]>;
    extraSites: Ref<PartnerSiteItem[]>;
    name: Ref<string>;
    managerId: Ref<string>;
    ownsWhatItCreates: boolean;
    people: Ref<Array<{ value: string; label: string }>>;
    issues: ComputedRef<WizardIssue[]>;
    errors: ComputedRef<WizardIssue[]>;
    warnings: ComputedRef<WizardIssue[]>;
    showErrors: Ref<boolean>;
    submitting: Ref<boolean>;
    submitError: Ref<string>;
    nextBlocker: ComputedRef<WizardIssue | null>;
    submitBlocker: ComputedRef<WizardIssue | null>;
    pick: (candidate: PartnerCandidate) => Promise<void>;
    clearCounterparty: () => void;
    addSite: (site: PartnerSiteItem) => void;
    removeSite: (siteId: string) => void;
    setName: (value: string) => void;
    goTo: (step: string) => void;
    submit: () => Promise<string | null>;
    fieldHasError: (field: WizardField) => boolean;
}

// The wizard keeps everything it was given when the server refuses; only a success leaves the page.
export function usePartnerWizard(
    focusField: (field: WizardField) => void = () => undefined,
    preselected: string | null = null,
): PartnerWizardState {
    const step = ref<WizardStepKey>('counterparty');
    const counterparty = ref<PartnerCandidate | null>(null);
    const ownSites = ref<PartnerSiteItem[]>([]);
    const extraSites = ref<PartnerSiteItem[]>([]);
    const name = ref('');
    const nameTouched = ref(false);
    const auth = useAuthStore();
    const ownsWhatItCreates = !auth.hasPermission('EditPartners');
    const managerId = ref(ownsWhatItCreates ? (auth.administrator?.id ?? '') : '');
    const people = ref<Array<{ value: string; label: string }>>([]);
    const showErrors = ref(false);
    const submitting = ref(false);
    const submitError = ref('');

    const issues = computed(() =>
        wizardIssues({
            counterparty: counterparty.value,
            ownSiteCount: ownSites.value.length,
            extraSiteCount: extraSites.value.length,
            name: name.value,
            managerId: managerId.value,
        }),
    );
    const errors = computed(() => errorsOf(issues.value));
    const warnings = computed(() => warningsOf(issues.value));
    const nextBlocker = computed(() => stepBlocker(issues.value, step.value));
    const submitBlocker = computed(() => firstError(issues.value));

    async function pick(candidate: PartnerCandidate): Promise<void> {
        counterparty.value = candidate;
        extraSites.value = [];
        if (!nameTouched.value || name.value.trim() === '') {
            name.value = candidate.name;
            nameTouched.value = false;
        }
        try {
            ownSites.value = await fetchCounterpartySites(candidate.counterpartyId);
        } catch (e) {
            console.warn('[partners] could not load the counterparty sites:', e);
            ownSites.value = [];
        }
    }

    function clearCounterparty(): void {
        counterparty.value = null;
        ownSites.value = [];
        extraSites.value = [];
    }

    function addSite(site: PartnerSiteItem): void {
        if (!extraSites.value.some(s => s.siteId === site.siteId)) extraSites.value.push(site);
    }

    function removeSite(siteId: string): void {
        extraSites.value = extraSites.value.filter(s => s.siteId !== siteId);
    }

    function setName(value: string): void {
        name.value = value;
        nameTouched.value = true;
    }

    function goTo(target: string): void {
        step.value = target as WizardStepKey;
        if (step.value === 'confirm') {
            showErrors.value = true;
            focusFirstError();
        }
    }

    function focusFirstError(): void {
        const first = firstError(issues.value);
        if (!first) return;
        if (first.step !== step.value) step.value = first.step;
        void nextTick(() => focusField(first.field));
    }

    const fieldHasError = (field: WizardField): boolean =>
        showErrors.value && errors.value.some(i => i.field === field);

    async function submit(): Promise<string | null> {
        if (submitting.value) return null;
        showErrors.value = true;
        submitError.value = '';
        if (submitBlocker.value) {
            focusFirstError();
            return null;
        }
        submitting.value = true;
        try {
            return await createPartner({
                counterpartyId: counterparty.value?.counterpartyId ?? '',
                name: name.value.trim(),
                responsibleAdministratorId: managerId.value,
                siteIds: extraSites.value.map(s => s.siteId),
            });
        } catch (e) {
            console.warn('[partners] could not create the partner:', e);
            submitError.value = partnerErrorKey(e, 'partners.wizard.submitFailed');
            return null;
        } finally {
            submitting.value = false;
        }
    }

    onMounted(() => {
        if (!ownsWhatItCreates) {
            fetchResponsibleCandidates()
                .then(list => {
                    people.value = list;
                })
                .catch(e => console.warn('[partners] could not load the managers:', e));
        }
        if (preselected) {
            fetchPartnerCandidate(preselected)
                .then(found => (found ? pick(found) : undefined))
                .catch(e => console.warn('[partners] could not load the counterparty:', e));
        }
    });

    return {
        step,
        counterparty,
        ownSites,
        extraSites,
        name,
        managerId,
        ownsWhatItCreates,
        people,
        issues,
        errors,
        warnings,
        showErrors,
        submitting,
        submitError,
        nextBlocker,
        submitBlocker,
        pick,
        clearCounterparty,
        addSite,
        removeSite,
        setName,
        goTo,
        submit,
        fieldHasError,
    };
}
