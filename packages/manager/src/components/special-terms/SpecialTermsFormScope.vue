<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvDateRangeField,
    MvFormField,
    MvInput,
    MvMultiSelect,
} from '@mivend/ui-kit';
import { fieldId } from '../../composables/useSpecialTermsForm';
import type { CounterpartyOption } from '../../api/discounts';
import type { PartyOption } from '../../api/specialTermsParties';
import SpecialTermsPartnerPicker from './SpecialTermsPartnerPicker.vue';
import type { SpecialTermsErrors, SpecialTermsFormState } from './specialTermsForm';

const props = defineProps<{
    errors: SpecialTermsErrors;
    customerOptions: CounterpartyOption[];
    partner: PartyOption | null;
    partnerTotal: number | null;
}>();
const form = defineModel<SpecialTermsFormState>('form', { required: true });
const search = defineModel<string>('search', { required: true });
const emit = defineEmits<{
    customers: [ids: string[]];
    partner: [partner: PartyOption | null];
    all: [];
}>();
const { t } = useI18n();

const message = (key: string | undefined): string | undefined =>
    key ? t(`specialTerms.form.errors.${key}`) : undefined;

const narrowing = ref(false);
const chosen = computed(() => form.value.counterpartyIds.length);
const coversAll = computed(
    () => props.partnerTotal !== null && chosen.value === props.partnerTotal,
);
const showList = computed(
    () => narrowing.value || !coversAll.value || !!props.errors.counterpartyIds,
);
const summary = computed(() => {
    if (coversAll.value)
        return props.partnerTotal === 1
            ? t('specialTerms.form.appliesToOne')
            : t('specialTerms.form.appliesToAll', { count: chosen.value });
    if (props.partnerTotal === null || chosen.value === 0) return '';
    return t('specialTerms.form.appliesToSome', { count: chosen.value, total: props.partnerTotal });
});

function setAll(value: boolean): void {
    form.value.allCustomers = value;
    if (value) emit('partner', null);
}
</script>

<template>
    <div class="special-terms-scope">
        <MvFormField :label="t('specialTerms.form.fields.title')" :error="message(errors.title)">
            <div :id="fieldId('title')">
                <MvInput
                    v-model="form.title"
                    size="sm"
                    :maxlength="200"
                    :error="!!errors.title"
                    :placeholder="t('specialTerms.form.titleHint')"
                />
            </div>
        </MvFormField>

        <div class="special-terms-scope__period">
            <div :id="fieldId('validFrom')">
                <MvDateRangeField
                    v-model:from="form.validFrom"
                    v-model:to="form.validTo"
                    :from-label="t('specialTerms.form.fields.validFrom')"
                    :to-label="t('specialTerms.form.fields.validTo')"
                    :from-error="!!errors.validFrom"
                    :to-error="!!errors.validTo"
                />
            </div>
            <p v-if="errors.validFrom || errors.validTo" class="special-terms-scope__error">
                {{ message(errors.validFrom ?? errors.validTo) }}
            </p>
        </div>

        <div :id="fieldId('partnerId')" class="special-terms-scope__customers">
            <MvCheckbox
                :model-value="form.allCustomers"
                :label="t('specialTerms.form.allCustomers')"
                multiline
                @update:model-value="setAll"
            />
            <SpecialTermsPartnerPicker
                v-if="!form.allCustomers"
                :partner="partner"
                :error="message(errors.partnerId)"
                @pick="emit('partner', $event)"
            />
        </div>

        <div
            v-if="!form.allCustomers && partner"
            class="special-terms-scope__customers"
            data-testid="special-terms-counterparties"
        >
            <p
                v-if="summary"
                class="special-terms-scope__summary"
                data-testid="special-terms-applies"
            >
                {{ summary }}
                <MvButton
                    v-if="partnerTotal !== 1 && coversAll"
                    variant="subtle"
                    size="sm"
                    type="button"
                    data-testid="special-terms-narrow"
                    @click="narrowing = !narrowing"
                >
                    {{ t('specialTerms.form.narrowDown') }}
                </MvButton>
                <MvButton
                    v-else-if="!coversAll && partnerTotal !== null"
                    variant="subtle"
                    size="sm"
                    type="button"
                    @click="emit('all')"
                >
                    {{ t('specialTerms.form.selectAll') }}
                </MvButton>
            </p>
            <MvFormField
                v-if="showList"
                :label="t('specialTerms.form.fields.counterpartyIds')"
                :error="message(errors.counterpartyIds)"
            >
                <div :id="fieldId('counterpartyIds')" class="special-terms-scope__customers">
                    <MvInput
                        v-model="search"
                        size="sm"
                        :placeholder="t('specialTerms.form.customerSearch')"
                    />
                    <MvMultiSelect
                        :model-value="form.counterpartyIds"
                        :options="customerOptions"
                        :error="!!errors.counterpartyIds"
                        @update:model-value="emit('customers', $event)"
                    />
                </div>
            </MvFormField>
        </div>
    </div>
</template>

<style scoped>
.special-terms-scope,
.special-terms-scope__customers {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
}

.special-terms-scope__summary {
    margin: 0;
    font-size: 13px;
}

.special-terms-scope__error {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--app-danger-btn);
}
</style>
