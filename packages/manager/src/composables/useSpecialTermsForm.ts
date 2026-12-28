import { customRef, nextTick, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import {
    requestDiscountGrant,
    saveDiscountGrantDraft,
    submitDiscountGrantDraft,
} from '../api/discounts';
import { fetchCounterpartyNames } from '../api/customers';
import { fetchSpecialTerms } from '../api/specialTerms';
import type { DiscountRegistryItem } from '../api/discountsList';
import {
    blankSpecialTermsForm,
    firstErrorField,
    toDraftInput,
    toGrantInput,
    validateSpecialTerms,
    type SpecialTermsErrors,
    type SpecialTermsField,
    TEMPLATE_KEYS,
} from '../components/special-terms/specialTermsForm';
import { fromMinorUnits } from '../components/special-terms/benefit';
import { useSpecialTermsLimits } from './useSpecialTermsLimits';
import { serverMessage } from '../utils/documentTemplateMessage';
import { blankDocumentScope, scopeActive, scopeReady } from '../utils/documentScope';
import { useAuthStore } from '../stores/auth';
import { useCurrency } from './useCurrency';
import { useFormAutosave } from './useFormAutosave';
import { useDocumentTemplate } from './useDocumentTemplate';
import { useSpecialTermsOptions } from './useSpecialTermsOptions';
import { useSpecialTermsParty } from './useSpecialTermsParty';

export const fieldId = (field: SpecialTermsField): string => `special-terms-field-${field}`;

export function focusField(field: SpecialTermsField): void {
    // The period shares one wrapper; its end is the last input in it.
    const isEnd = field === 'validTo';
    const wrapper = document.getElementById(fieldId(isEnd ? 'validFrom' : field));
    wrapper?.scrollIntoView({ block: 'center' });
    const controls = wrapper?.querySelectorAll<HTMLElement>(
        isEnd ? 'input' : 'input, select, textarea, button',
    );
    controls?.[isEnd ? controls.length - 1 : 0]?.focus();
}

export function useSpecialTermsForm() {
    const { t } = useI18n();
    const route = useRoute();
    const router = useRouter();
    const form = reactive(blankSpecialTermsForm());
    const options = useSpecialTermsOptions(
        () => form.counterpartyIds,
        () => form.partnerId,
    );
    const party = useSpecialTermsParty(form, options.remember);
    const templates = useDocumentTemplate('special-terms', form, TEMPLATE_KEYS);
    const limits = useSpecialTermsLimits();
    const check = (mode: 'draft' | 'submit'): SpecialTermsErrors =>
        validateSpecialTerms(
            form,
            mode,
            Date.now(),
            { required: templates.options.value.required, selected: templates.selected.value },
            limits.caps.value,
        );
    const { currencyCode } = useCurrency();
    watch(currencyCode, code => (form.currencyCode = code ?? ''), { immediate: true });
    // The customer's own price type is the default; a person who picked another one keeps it.
    watch(options.contractPriceType, found => {
        if (found && !form.priceTypeCode) form.priceTypeCode = found.code;
    });
    const errors = ref<SpecialTermsErrors>({});
    const serverError = ref('');
    const busy = ref<'' | 'draft' | 'submit'>('');
    const saved = ref(false);
    // The draft being edited; a new form's uuid keeps a repeated save from making a second one.
    const draftId = ref(typeof route.params.id === 'string' ? route.params.id : '');
    const draftUuid = globalThis.crypto?.randomUUID?.() ?? null;
    const draftContract = ref<string | null>(null);
    let supersedes: string | null = null;
    const ready = ref(false);
    const renewed = ref<DiscountRegistryItem | null>(null);
    let checked = false;
    const scope = reactive(blankDocumentScope());
    // Only a plain new form keeps unsaved values: a draft, a renewal or a link starts from server data.
    const plainNew =
        !draftId.value &&
        !['renew', 'counterparty', 'partner'].some(key => typeof route.query[key] === 'string');
    const draftState = reactive({ form, scope });
    const auth = useAuthStore();
    const autosave = useFormAutosave({
        form: customRef<typeof draftState>(() => ({
            get: () => draftState,
            set: next => {
                Object.assign(form, next.form);
                Object.assign(scope, next.scope);
            },
        })),
        userId: () => (plainNew ? (auth.administrator?.id ?? null) : null),
        slot: 'special-terms:new',
        settle: () => undefined,
    });
    const scopeBlock = shallowRef<{ save: (entryId: string) => Promise<void> } | null>(null);

    function refuseUnfinishedScope(): boolean {
        if (scopeReady(scope)) return false;
        serverError.value = t('scopeBuilder.document.incomplete');
        return true;
    }

    async function pick(ids: string[]): Promise<void> {
        const names = await fetchCounterpartyNames(ids);
        options.remember(ids.map(id => ({ value: id, label: names.get(id) ?? id })));
        form.counterpartyIds = ids;
    }

    function fill(entry: DiscountRegistryItem & { commitmentExceptionReason?: string | null }) {
        const day = (value: string | null): string => value?.slice(0, 10) ?? '';
        Object.assign(form, {
            templateUuid: entry.template?.uuid ?? '',
            title: entry.title ?? '',
            priceTypeCode: entry.priceTypeCode ?? '',
            facetCode: entry.facetCode ?? '',
            facetValueCode: entry.facetValueCode ?? '',
            percent: entry.percent === null ? '' : String(Math.abs(entry.percent)),
            benefitType: entry.benefitType,
            fixedPrice: entry.fixedPrice == null ? '' : fromMinorUnits(entry.fixedPrice),
            productIds: entry.productIds ?? [],
            validFrom: day(entry.validFrom),
            validTo: day(entry.validTo),
            justification: entry.justification ?? '',
            contractCommitmentId: entry.contractCommitmentId ?? '',
            commitmentExceptionReason: entry.commitmentExceptionReason ?? '',
            commitmentMissAction: entry.commitmentMissAction ?? '',
            commitmentLevel: entry.commitmentLevel ?? '',
            allowsBelowFloor: entry.allowsBelowFloor,
        });
    }

    async function loadDraft(): Promise<void> {
        const detail = await fetchSpecialTerms(draftId.value);
        if (!detail || detail.entry.status !== 'draft') {
            await router.replace({ name: 'special-terms-detail', params: { id: draftId.value } });
            return;
        }
        fill(detail.entry);
        draftContract.value = detail.entry.contractNumber;
        await party.restore(detail.entry.partnerIds);
        await pick(detail.entry.counterpartyIds ?? []);
    }

    // A renewal starts from the terms it extends; the commitment and the reason are given anew.
    async function prefill(): Promise<void> {
        const query = (key: string): string =>
            typeof route.query[key] === 'string' ? (route.query[key] as string) : '';
        if (draftId.value) {
            await loadDraft();
            return;
        }
        if (autosave.restored.value) {
            await party.restore(form.partnerId ? [form.partnerId] : null);
            await pick(form.counterpartyIds);
            return;
        }
        const renewId = query('renew');
        if (renewId) {
            const detail = await fetchSpecialTerms(renewId);
            if (!detail) return;
            renewed.value = detail.entry;
            supersedes = detail.entry.ruleErpId;
            fill({ ...detail.entry, justification: null, contractCommitmentId: null });
            Object.assign(form, {
                validFrom: '',
                validTo: '',
                allowsBelowFloor: false,
                allCustomers: !detail.entry.counterpartyIds?.length,
            });
            await party.restore(detail.entry.partnerIds);
            await pick(detail.entry.counterpartyIds ?? []);
        } else if (query('counterparty')) {
            await party.fromCounterparty(query('counterparty'));
            await pick([query('counterparty')]);
        } else if (query('partner')) {
            await party.fromPartner(query('partner'));
        }
    }

    onMounted(async () => {
        void limits.load();
        try {
            await prefill();
        } catch (e) {
            serverError.value = e instanceof Error ? e.message : t('specialTerms.form.loadFailed');
        } finally {
            ready.value = true;
        }
    });

    watch(
        form,
        () => {
            if (checked) errors.value = check('submit');
        },
        { deep: true },
    );

    async function submit(): Promise<void> {
        saved.value = false;
        errors.value = check('submit');
        const repeated =
            !!renewed.value?.justification &&
            form.justification.trim() === renewed.value.justification.trim();
        if (repeated) errors.value.justification = 'renewalReason';
        checked = true;
        const first = firstErrorField(errors.value);
        if (first) {
            await nextTick();
            focusField(first);
            return;
        }
        if (refuseUnfinishedScope()) return;
        await send('submit', async () => {
            let id: string;
            // A limited document goes through a draft, so its scope exists before approval starts.
            if (draftId.value || scopeActive(scope)) {
                // What is on screen is what gets sent, so it is saved first.
                await saveDraftNow();
                id = (await submitDiscountGrantDraft(draftId.value)).id;
            } else {
                id = (await requestDiscountGrant(toGrantInput(form, supersedes))).id;
            }
            clearDraft();
            await router.push({ name: 'special-terms-detail', params: { id } });
        });
    }

    function discardDraft(): void {
        autosave.discard();
        void party.choose(null);
    }

    function clearDraft(): void {
        autosave.commit(JSON.parse(JSON.stringify(draftState)), 'special-terms:saved');
    }

    async function saveDraftNow(): Promise<void> {
        const { id } = await saveDiscountGrantDraft(
            toDraftInput(form, supersedes),
            draftId.value || null,
            draftUuid,
        );
        draftId.value = id;
        await scopeBlock.value?.save(id);
    }

    async function send(kind: 'draft' | 'submit', work: () => Promise<void>): Promise<void> {
        if (busy.value) return;
        busy.value = kind;
        serverError.value = '';
        saved.value = false;
        try {
            await work();
        } catch (e) {
            serverError.value = serverMessage(t, e, t('specialTerms.form.submitFailed'));
        } finally {
            busy.value = '';
        }
    }

    async function saveDraft(): Promise<void> {
        checked = false;
        errors.value = check('draft');
        const first = firstErrorField(errors.value);
        if (first) {
            await nextTick();
            focusField(first);
            return;
        }
        if (refuseUnfinishedScope()) return;
        await send('draft', async () => {
            await saveDraftNow();
            clearDraft();
            await router.replace({ name: 'special-terms-edit', params: { id: draftId.value } });
            saved.value = true;
        });
    }

    return {
        form,
        caps: limits.caps,
        options,
        party,
        templates,
        errors,
        serverError,
        busy,
        saved,
        ready,
        renewed,
        draftId,
        draftContract,
        scope,
        scopeBlock,
        submit,
        saveDraft,
        restored: autosave.restored,
        discardDraft,
    };
}
