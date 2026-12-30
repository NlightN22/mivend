import {
    computed,
    customRef,
    nextTick,
    onMounted,
    reactive,
    ref,
    watch,
    type ComputedRef,
    type Ref,
} from 'vue';
import { useI18n } from 'vue-i18n';
import {
    fetchFacets,
    fetchPriceTypeCodes,
    type CounterpartyOption,
    type FacetOption,
} from '../api/discounts';
import { fetchCounterpartyNames } from '../api/customers';
import { createMarketingActivity } from '../api/marketing';
import {
    blankDocumentScope,
    newDocumentTree,
    scopeReady,
    type DocumentScopeState,
} from '../utils/documentScope';
import { parseBudgetMinor } from '../utils/marketingBudget';
import { fundingSharesToInput } from '../utils/rebateFunding';
import {
    MARKETING_FORM_FIELDS,
    MARKETING_TEMPLATE_KEYS,
    validateMarketingForm,
    type MarketingFormErrors,
    type MarketingFormField,
    type MarketingFormValues,
} from '../utils/marketingFormValidation';
import { useAuthStore } from '../stores/auth';
import {
    emptyLadder,
    ladderErrors,
    ladderFromValue,
    type LadderError,
    type LadderForm,
} from '../utils/ladderForm';
import { quantityDefaults, type QuantityForm } from '../utils/giftBundleForm';
import { extraInput, extraValid, type ExtraMechanicForm } from '../utils/marketingExtraMechanics';
import { useMarketingMechanic } from './useMarketingMechanic';
import type { PartyOption } from '../api/specialTermsParties';
import { usePartnerCounterpartyOptions } from './usePartnerCounterpartyOptions';
import { useSpecialTermsParty } from './useSpecialTermsParty';
import { useDocumentTemplate, type DocumentTemplateState } from './useDocumentTemplate';
import { serverMessage } from '../utils/documentTemplateMessage';
import { useFormAutosave } from './useFormAutosave';

export interface MarketingFormState {
    // Without it the activity is for everyone the conditions select, never for named clients.
    namesClients: boolean;
    scope: DocumentScopeState;
    templates: DocumentTemplateState;
    form: MarketingFormValues &
        QuantityForm & {
            benefitType: string;
            ladder: LadderForm;
            fixedPrice: string;
            productIds: string[];
            extras: ExtraMechanicForm[];
            contractCommitmentId: string;
            commitmentExceptionReason: string;
        };
    priceTypes: Ref<string[]>;
    facets: Ref<FacetOption[]>;
    facetValueOptions: ComputedRef<{ value: string; label: string }[]>;
    customerSearch: Ref<string>;
    customerOptions: ComputedRef<CounterpartyOption[]>;
    errors: Ref<MarketingFormErrors>;
    summary: ComputedRef<{ field: MarketingFormField; message: string }[]>;
    serverError: Ref<string>;
    submitting: Ref<boolean>;
    partner: Ref<PartyOption | null>;
    choosePartner: (partner: PartyOption | null) => Promise<void>;
    setAllCustomers: (value: boolean) => void;
    updateCustomers: (ids: string[]) => void;
    pickFacet: (code: string) => void;
    mechanics: ComputedRef<string[]>;
    pickMechanic: (value: string) => void;
    quantityKind: ComputedRef<'gift' | 'bundle' | null>;
    byProducts: ComputedRef<boolean>;
    ladderLocked: ComputedRef<boolean>;
    stepErrors: ComputedRef<Record<string, LadderError>>;
    clearError: (field: MarketingFormField) => void;
    submit: () => Promise<string | null>;
    restored: Ref<boolean>;
    discardDraft: () => void;
}

// Returns the new activity id, or null when a check failed (the errors are then set and the caller focuses the first).
export function useMarketingForm(
    focusField: (field: MarketingFormField) => void,
    partnerId?: string,
): MarketingFormState {
    const { t } = useI18n();
    const priceTypes = ref<string[]>([]);
    const facets = ref<FacetOption[]>([]);
    const submitting = ref(false);
    const serverError = ref('');
    const errors = ref<MarketingFormErrors>({});
    const namesClients = useAuthStore().hasPermission('ReadCounterparty');
    const scope = reactive(blankDocumentScope());
    const form = reactive({
        templateUuid: '',
        title: '',
        goal: '',
        budget: '',
        targetSales: '',
        fundingOwn: '',
        fundingSupplier: '',
        priceTypeCode: '',
        priceTypeCodes: [] as string[],
        facetCode: '',
        facetValueCode: '',
        percent: '',
        benefitType: 'additional-discount',
        ladder: emptyLadder(),
        ...quantityDefaults(),
        fixedPrice: '',
        productIds: [] as string[],
        extras: [] as ExtraMechanicForm[],
        periodFrom: '',
        periodTo: '',
        justification: '',
        allCustomers: !namesClients,
        partnerId: '',
        counterpartyIds: [] as string[],
        contractCommitmentId: '',
        commitmentExceptionReason: '',
    });

    // Typed values and the scope survive a reload of this tab; a created activity clears them.
    const draftState = reactive({ form, scope });
    const draftHolder = customRef<typeof draftState>(() => ({
        get: () => draftState,
        set: next => {
            Object.assign(form, next.form);
            Object.assign(scope, next.scope);
        },
    }));
    const auth = useAuthStore();
    const autosave = useFormAutosave({
        form: draftHolder,
        userId: () => auth.administrator?.id ?? null,
        slot: `marketing-activity:new:${partnerId ?? ''}`,
        settle: () => undefined,
    });

    const facetValueOptions = computed(() => {
        const facet = facets.value.find(f => f.code === form.facetCode);
        return facet ? facet.values.map(v => ({ value: v.code, label: v.name })) : [];
    });
    const { customerSearch, customerOptions, remember } = usePartnerCounterpartyOptions(
        () => form.counterpartyIds,
        () => form.partnerId,
    );
    const party = useSpecialTermsParty(form, remember);
    const templates = useDocumentTemplate('marketing-activity', form, MARKETING_TEMPLATE_KEYS);
    watch(
        () => form.templateUuid,
        () => clearError('templateUuid'),
    );
    // Without a template the mechanics are open; a template offers only its own.
    const { mechanics, quantityKind, byProducts, input } = useMarketingMechanic(form, templates);
    watch(
        () => templates.selected.value,
        template => {
            if (template?.ladder) form.ladder = ladderFromValue(template.ladder);
        },
    );
    const ladderLocked = computed(() => !!templates.selected.value?.ladder?.locked);
    const stepErrors = computed(() => {
        if (!errors.value.ladder) return {};
        const { min, max } = templates.state('discountPercent');
        return ladderErrors(form.ladder, { min, max });
    });
    function pickMechanic(value: string): void {
        form.benefitType = value;
        clearError('percent');
        clearError('ladder');
        clearError('quantityMechanic');
    }
    // A commitment belongs to the named counterparties, so a new set starts without one.
    watch(
        () => form.counterpartyIds.join(','),
        () => {
            form.contractCommitmentId = '';
            clearError('counterpartyIds');
        },
    );
    const summary = computed(() =>
        MARKETING_FORM_FIELDS.flatMap(field =>
            errors.value[field]
                ? [{ field, message: t(`marketing.form.errors.${errors.value[field]}`) }]
                : [],
        ),
    );

    function updateCustomers(ids: string[]): void {
        remember(customerOptions.value);
        form.counterpartyIds = ids;
    }
    async function choosePartner(next: PartyOption | null): Promise<void> {
        clearError('partnerId');
        try {
            await party.choose(next);
        } catch (e) {
            serverError.value = e instanceof Error ? e.message : t('marketing.form.loadFailed');
        }
    }
    function setAllCustomers(value: boolean): void {
        form.allCustomers = value;
        clearError('partnerId');
        clearError('counterpartyIds');
        if (value) void choosePartner(null);
    }
    function pickFacet(code: string): void {
        form.facetCode = code;
        form.facetValueCode = '';
        clearError('facetCode');
    }
    function clearError(field: MarketingFormField): void {
        if (!errors.value[field]) return;
        errors.value = { ...errors.value, [field]: undefined };
    }

    // A restored draft holds ids only; the partner and the client names are read again.
    async function rehydrateDraft(): Promise<void> {
        if (!autosave.restored.value) return;
        try {
            if (form.partnerId) await party.restore([form.partnerId]);
            if (form.counterpartyIds.length) {
                const names = await fetchCounterpartyNames(form.counterpartyIds);
                remember(
                    form.counterpartyIds.map(id => ({ value: id, label: names.get(id) ?? id })),
                );
            }
        } catch (e) {
            console.warn('[marketing] could not read the restored draft parties:', e);
        }
    }

    onMounted(async () => {
        try {
            [priceTypes.value, facets.value] = await Promise.all([
                fetchPriceTypeCodes(),
                fetchFacets(),
            ]);
        } catch (e) {
            serverError.value = e instanceof Error ? e.message : t('marketing.form.submitFailed');
        }
        await rehydrateDraft();
        if (!partnerId || !namesClients) return;
        try {
            await party.fromPartner(partnerId);
        } catch (e) {
            serverError.value = e instanceof Error ? e.message : t('marketing.form.loadFailed');
        }
    });

    async function submit(): Promise<string | null> {
        serverError.value = '';
        errors.value = validateMarketingForm(form, {
            required: templates.options.value.required,
            selected: templates.selected.value,
        });
        const first = MARKETING_FORM_FIELDS.find(f => errors.value[f]);
        if (first) {
            await nextTick();
            focusField(first);
            return null;
        }
        if (form.extras.some(e => !extraValid(e))) {
            serverError.value = t('marketing.extra.invalid');
            return null;
        }
        if (!scopeReady(scope)) {
            serverError.value = t('scopeBuilder.document.incomplete');
            return null;
        }
        submitting.value = true;
        try {
            const named = !form.allCustomers;
            const { id } = await createMarketingActivity({
                templateUuid: form.templateUuid || null,
                title: form.title.trim(),
                goal: form.goal.trim() || null,
                budget: parseBudgetMinor(form.budget) as number | null,
                targetSales: parseBudgetMinor(form.targetSales) as number | null,
                ...fundingSharesToInput(form),
                priceTypeCode: form.priceTypeCodes[0] ?? form.priceTypeCode,
                priceTypeCodes: form.priceTypeCodes.length > 1 ? form.priceTypeCodes : null,
                facetCode: quantityKind.value || byProducts.value ? null : form.facetCode,
                facetValueCode: quantityKind.value || byProducts.value ? null : form.facetValueCode,
                ...input(),
                extraMechanics: form.extras.length ? form.extras.map(extraInput) : null,
                periodFrom: new Date(form.periodFrom).toISOString(),
                periodTo: new Date(form.periodTo).toISOString(),
                justification: form.justification.trim(),
                partnerId: named ? form.partnerId : null,
                counterpartyIds: named ? form.counterpartyIds : null,
                contractCommitmentId: named ? form.contractCommitmentId || null : null,
                commitmentExceptionReason: named
                    ? form.commitmentExceptionReason.trim() || null
                    : null,
                applicability: newDocumentTree(scope),
            });
            autosave.commit(JSON.parse(JSON.stringify(draftState)), 'marketing-activity:created');
            return id;
        } catch (e) {
            serverError.value = serverMessage(t, e, t('marketing.form.submitFailed'));
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return {
        namesClients,
        scope,
        templates,
        form,
        priceTypes,
        facets,
        facetValueOptions,
        customerSearch,
        customerOptions,
        partner: party.partner,
        choosePartner,
        setAllCustomers,
        errors,
        summary,
        serverError,
        submitting,
        updateCustomers,
        pickFacet,
        mechanics,
        byProducts,
        pickMechanic,
        quantityKind,
        ladderLocked,
        stepErrors,
        clearError,
        submit,
        restored: autosave.restored,
        discardDraft: autosave.discard,
    };
}
