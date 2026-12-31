<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
    MvSwitch,
} from '@mivend/ui-kit';
import { adminApi } from '../../api/client';
import { ContractDefaultPriceTypeDocument } from '../../api/generated/graphql';
import type { ContractSettings, ContractView } from '../../api/contracts';
import { SETTLEMENT_MODES } from '../../api/contractRules';
import { formOptions, useContractForm } from '../../composables/useContractForm';
import type { ContractLookups } from '../../composables/useContractLookups';
import { useContractRelatedTerms } from '../../composables/useContractRelatedTerms';
import { contractTermsLink } from '../../utils/partnerTermsLinks';
import BrandPicker from './BrandPicker.vue';
import ContractEquipmentFields from './ContractEquipmentFields.vue';
import ContractRenewalFields from './ContractRenewalFields.vue';
import { contractTypeLabel, loadNonCreditTypes, nonCreditTypes } from './contractTypes';

const props = defineProps<{
    contract?: ContractView;
    counterpartyId: string;
    siblings: ContractView[];
    settings: ContractSettings;
    lookups: ContractLookups;
}>();
const emit = defineEmits<{ close: []; saved: [contract: ContractView] }>();
const { t } = useI18n();

const editing = computed(() => props.contract !== undefined);
const form = useContractForm(
    props.contract ? { contract: props.contract } : { counterpartyId: props.counterpartyId },
    props.settings,
);
const { fields, errors, submitted } = form;
const options = formOptions(props.siblings);
const typeSuggestions = computed(() => [
    ...new Set([...options.contractTypes, ...nonCreditTypes.value]),
]);
onMounted(loadNonCreditTypes);
onMounted(async () => {
    if (editing.value || fields.value.priceTypeId) return;
    const result = await adminApi(ContractDefaultPriceTypeDocument, {
        counterpartyId: props.counterpartyId,
    }).catch(() => null);
    if (result?.contractDefaultPriceType && !fields.value.priceTypeId)
        fields.value.priceTypeId = result.contractDefaultPriceType;
});
const related = useContractRelatedTerms(props.contract?.number ?? null, props.counterpartyId);

// The dictionary first, then what the customer's other contracts and this form already carry, so a picker is never blank.
function choices(
    listed: { value: string; label: string }[],
    field: 'organizationId' | 'priceTypeId',
    name: (id: string) => string,
): { value: string; label: string }[] {
    const ids = [...props.siblings.map(c => c[field]), fields.value[field]].filter(Boolean);
    const extra = [...new Set(ids)]
        .filter(id => !listed.some(o => o.value === id))
        .map(id => ({ value: id, label: name(id) }));
    return [...listed, ...extra];
}
const organizationChoices = computed(() =>
    choices(
        props.lookups.organizationOptions.value,
        'organizationId',
        props.lookups.organizationName,
    ),
);
const priceTypeChoices = computed(() =>
    choices(props.lookups.priceTypeOptions.value, 'priceTypeId', props.lookups.priceTypeName),
);
const modes = SETTLEMENT_MODES.map(m => ({
    value: m,
    label: t(`contracts.terms.settlementModes.${m}`),
}));
const err = (key: string): string | undefined => (submitted.value ? errors.value[key] : undefined);
const termError = computed(() =>
    submitted.value || fields.value.validTo ? errors.value.term : undefined,
);

watch(
    () => props.lookups.defaultCurrency.value,
    code => {
        if (!editing.value && !fields.value.currency) fields.value.currency = code;
    },
    { immediate: true },
);

async function save(): Promise<void> {
    const saved = await form.submit();
    if (saved) emit('saved', saved);
}
</script>

<template>
    <MvModal
        :close-label="t('contracts.card.close')"
        :title="t(editing ? 'contracts.form.editTitle' : 'contracts.form.createTitle')"
        @close="emit('close')"
    >
        <form class="contract-form" @submit.prevent="save">
            <MvNotice
                v-if="editing && related.terms.value.total"
                variant="warning"
                data-testid="contract-related-terms"
            >
                {{
                    t('contracts.form.relatedTerms', {
                        count: related.terms.value.total,
                        numbers: related.terms.value.numbers.join(', '),
                    })
                }}
                <RouterLink :to="contractTermsLink(props.contract?.number ?? '')">{{
                    t('contracts.form.relatedTermsOpen')
                }}</RouterLink>
            </MvNotice>
            <MvFormField
                :label="t('contracts.terms.name')"
                :error="err('name')"
                :required="!editing"
            >
                <MvInput v-model="fields.name" data-testid="contract-name" />
            </MvFormField>
            <template v-if="!editing">
                <MvFormField
                    :label="t('contracts.terms.organization')"
                    :error="err('organizationId')"
                    required
                >
                    <MvSelect
                        v-if="organizationChoices.length"
                        v-model="fields.organizationId"
                        :options="organizationChoices"
                    />
                    <MvInput v-else v-model="fields.organizationId" />
                </MvFormField>
                <div class="contract-form__pair">
                    <MvFormField
                        :label="t('contracts.terms.currency')"
                        :error="err('currency')"
                        required
                    >
                        <MvSelect
                            v-model="fields.currency"
                            :options="lookups.currencyOptions.value"
                        />
                    </MvFormField>
                    <MvFormField
                        :label="t('contracts.terms.contractDate')"
                        :error="err('contractDate')"
                        required
                    >
                        <MvDateField v-model="fields.contractDate" />
                    </MvFormField>
                </div>
                <div class="contract-form__pair">
                    <MvFormField
                        :label="t('contracts.terms.contractType')"
                        :error="err('contractType')"
                        required
                    >
                        <MvInput
                            v-model="fields.contractType"
                            list="contract-contractTypes"
                        /><datalist id="contract-contractTypes">
                            <option v-for="v in typeSuggestions" :key="v" :value="v">
                                {{ contractTypeLabel(v) }}
                            </option>
                        </datalist>
                    </MvFormField>
                    <MvFormField :label="t('contracts.terms.settlementMode')" required>
                        <MvSelect v-model="fields.settlementMode" :options="modes" />
                    </MvFormField>
                </div>
            </template>
            <MvFormField
                :label="t('contracts.terms.priceTypeId')"
                :error="err('priceTypeId')"
                required
            >
                <MvSelect
                    v-if="priceTypeChoices.length"
                    v-model="fields.priceTypeId"
                    :options="priceTypeChoices"
                />
                <MvInput v-else v-model="fields.priceTypeId" />
            </MvFormField>
            <div class="contract-form__pair">
                <MvFormField
                    :label="t('contracts.terms.contractKind')"
                    :error="err('contractKind')"
                    required
                >
                    <MvInput v-model="fields.contractKind" list="contract-contractKinds" /><datalist
                        id="contract-contractKinds"
                    >
                        <option v-for="v in options.contractKinds" :key="v" :value="v" />
                    </datalist>
                </MvFormField>
                <MvFormField
                    :label="t('contracts.terms.paymentKind')"
                    :error="err('paymentKind')"
                    :required="!editing"
                >
                    <MvInput v-model="fields.paymentKind" list="contract-paymentKinds" /><datalist
                        id="contract-paymentKinds"
                    >
                        <option v-for="v in options.paymentKinds" :key="v" :value="v" />
                    </datalist>
                </MvFormField>
            </div>
            <MvFormField
                :label="t('contracts.terms.paymentDelayDays')"
                :error="err('paymentDelayDays')"
            >
                <MvInput v-model="fields.paymentDelayDays" inputmode="numeric" />
            </MvFormField>
            <MvFormField :label="t('contracts.terms.brandManufacturerId')">
                <BrandPicker v-model="fields.brandManufacturerId" />
            </MvFormField>
            <div class="contract-form__pair">
                <MvFormField :label="t('contracts.terms.validFrom')" required>
                    <MvDateField v-model="fields.validFrom" />
                </MvFormField>
                <MvFormField :label="t('contracts.terms.validTo')" :error="termError" required>
                    <MvDateField v-model="fields.validTo" />
                </MvFormField>
            </div>
            <p class="contract-form__hint">
                {{ t('contracts.form.maxTerm', { months: settings.maxTermMonths }) }}
            </p>
            <MvSwitch v-model="fields.isActive" :label="t('contracts.terms.isActive')" />
            <ContractRenewalFields
                v-if="editing"
                v-model:auto="fields.autoRenewal"
                v-model:notice-days="fields.renewalNoticeDays"
                :error="err('renewalNoticeDays')"
            />
            <ContractEquipmentFields
                v-if="editing && nonCreditTypes.includes(fields.contractType)"
                v-model:value="fields.equipmentValue"
                v-model:percent="fields.equipmentWriteOffPercent"
                :error="err('equipment')"
            />
            <MvFormField
                v-if="form.needsReason.value"
                :label="t('contracts.form.reason')"
                :error="err('reason')"
                required
            >
                <MvInput v-model="form.reason.value" data-testid="contract-reason" />
                <p class="contract-form__hint">{{ t('contracts.form.reasonHint') }}</p>
            </MvFormField>
            <MvNotice v-if="form.failure.value" variant="error">{{ form.failure.value }}</MvNotice>
            <div class="contract-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('contracts.form.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :loading="form.saving.value"
                    data-testid="contract-save"
                    >{{ t(editing ? 'contracts.form.save' : 'contracts.form.create') }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.contract-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.contract-form__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.contract-form__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.contract-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

@media (max-width: 800px) {
    .contract-form__pair {
        grid-template-columns: 1fr;
    }
}
</style>
