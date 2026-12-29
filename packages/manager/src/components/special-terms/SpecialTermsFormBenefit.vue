<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import { fieldId } from '../../composables/specialTermsFocus';
import type { FacetOption } from '../../api/discounts';
import { BENEFIT_TYPES, benefitTypeLabel } from './benefit';
import type { DocumentTemplate } from '../../api/documentTemplates';
import { fieldState } from '../../utils/documentTemplate';
import TemplateRangeHint from '../document-template/TemplateRangeHint.vue';
import SpecialTermsProductPicker from './SpecialTermsProductPicker.vue';
import SpecialTermsSteps from './SpecialTermsSteps.vue';
import { usesSteps } from './specialTermsLadder';
import type { SpecialTermsErrors, SpecialTermsFormState } from './specialTermsForm';

const props = defineProps<{
    errors: SpecialTermsErrors;
    priceTypes: string[];
    priceTypeNames: Map<string, string>;
    contractPriceType: { code: string; name: string } | null;
    facets: FacetOption[];
    template: DocumentTemplate | null;
}>();
const form = defineModel<SpecialTermsFormState>('form', { required: true });
const { t } = useI18n();

// The codes the person may pick plus the customer's own; a name is shown, never the code.
const priceTypeChoices = computed(() => {
    const codes = new Set(props.priceTypes);
    if (props.contractPriceType) codes.add(props.contractPriceType.code);
    return [...codes].map(code => ({
        value: code,
        label:
            props.priceTypeNames.get(code) ??
            (props.contractPriceType?.code === code ? props.contractPriceType.name : code),
    }));
});
const priceTypeFixed = computed(() => priceTypeChoices.value.length <= 1);
watch(
    priceTypeChoices,
    choices => {
        if (choices.length === 1 && !form.value.priceTypeCode)
            form.value.priceTypeCode = choices[0].value;
    },
    { immediate: true },
);

const message = (key: string | undefined): string | undefined =>
    key ? t(`specialTerms.form.errors.${key}`) : undefined;

const values = computed(
    () => props.facets.find(f => f.code === form.value.facetCode)?.values ?? [],
);
const facetName = computed(
    () => props.facets.find(f => f.code === form.value.facetCode)?.name ?? '',
);
const coverage = computed(() => {
    if (!form.value.facetCode) return t('specialTerms.form.coversAll');
    const value = values.value.find(v => v.code === form.value.facetValueCode)?.name;
    return value
        ? t('specialTerms.form.coversValue', { facet: facetName.value, value })
        : t('specialTerms.form.coversFacet', { facet: facetName.value });
});
const fixed = computed(() => form.value.benefitType === 'fixed-price');
const HINTS: Record<string, string> = {
    'final-discount': 'finalHint',
    'fixed-price': 'fixedHint',
    markup: 'markupHint',
};
const PERCENT_LABELS: Record<string, string> = {
    'final-discount': 'specialTerms.benefit.finalPercent',
    markup: 'specialTerms.benefit.markupPercent',
};
// A markup is relative to the customer's own price type, like an additional discount.
const ownPriceType = computed(() =>
    ['additional-discount', 'markup'].includes(form.value.benefitType),
);
const benefits = computed(() =>
    BENEFIT_TYPES.filter(type => props.template?.benefitTypes.includes(type) ?? true),
);
const percentRule = computed(() => fieldState(props.template, 'discountPercent'));
const priceRule = computed(() => fieldState(props.template, 'fixedPrice'));
const byProducts = ref(false);
watch(
    () => form.value.productIds.length,
    length => {
        if (length) byProducts.value = true;
    },
    { immediate: true },
);

function setFacet(code: string): void {
    form.value.facetCode = code;
    form.value.facetValueCode = '';
}

function setScope(scope: string): void {
    byProducts.value = scope === 'products';
    if (byProducts.value) setFacet('');
    else form.value.productIds = [];
}
</script>

<template>
    <div class="special-terms-benefit">
        <div class="special-terms-benefit__wide">
            <MvFormField :label="t('specialTerms.detail.benefitType')">
                <MvSelect
                    v-model="form.benefitType"
                    :title="t('specialTerms.detail.benefitType')"
                    data-testid="special-terms-benefit-type"
                    :options="benefits.map(value => ({ value, label: benefitTypeLabel(value) }))"
                />
            </MvFormField>
            <p v-if="HINTS[form.benefitType]" class="special-terms-benefit__hint">
                {{ t(`specialTerms.benefit.${HINTS[form.benefitType]}`) }}
            </p>
        </div>
        <MvFormField v-if="fixed" :label="t('specialTerms.benefit.appliesTo')">
            <MvSelect
                :model-value="byProducts ? 'products' : 'group'"
                :title="t('specialTerms.benefit.appliesTo')"
                data-testid="special-terms-benefit-scope"
                :options="[
                    { value: 'group', label: t('specialTerms.benefit.group') },
                    { value: 'products', label: t('specialTerms.benefit.products') },
                ]"
                @update:model-value="setScope"
            />
        </MvFormField>
        <div
            v-if="fixed && byProducts"
            :id="fieldId('productIds')"
            class="special-terms-benefit__wide"
        >
            <MvFormField
                :label="t('specialTerms.detail.products')"
                :error="message(errors.productIds)"
            >
                <SpecialTermsProductPicker v-model="form.productIds" />
            </MvFormField>
        </div>
        <template v-else>
            <div :id="fixed ? fieldId('productIds') : undefined">
                <MvFormField
                    :label="t('specialTerms.form.fields.productGroup')"
                    :error="fixed ? message(errors.productIds) : undefined"
                >
                    <MvSelect
                        :model-value="form.facetCode"
                        :title="t('specialTerms.form.fields.productGroup')"
                        :options="[
                            { value: '', label: t('specialTerms.form.allProducts') },
                            ...facets.map(f => ({ value: f.code, label: f.name })),
                        ]"
                        @update:model-value="setFacet"
                    />
                </MvFormField>
            </div>
            <MvFormField
                v-if="values.length"
                :label="facetName || t('specialTerms.form.fields.value')"
            >
                <MvSelect
                    v-model="form.facetValueCode"
                    :title="facetName || t('specialTerms.form.fields.value')"
                    :options="[
                        { value: '', label: t('specialTerms.form.valueNotChosen') },
                        ...values.map(v => ({ value: v.code, label: v.name })),
                    ]"
                />
            </MvFormField>
            <p class="special-terms-benefit__hint" data-testid="special-terms-coverage">
                {{ coverage }}
            </p>
        </template>
        <MvFormField
            :label="
                t(
                    ownPriceType
                        ? 'specialTerms.form.fields.priceTypeCode'
                        : 'specialTerms.benefit.priceList',
                )
            "
            :error="message(errors.priceTypeCode)"
        >
            <div :id="fieldId('priceTypeCode')">
                <p
                    v-if="priceTypeFixed && priceTypeChoices.length"
                    data-testid="special-terms-price-type"
                >
                    {{ priceTypeChoices[0].label }}
                </p>
                <MvSelect
                    v-else
                    v-model="form.priceTypeCode"
                    :title="t('specialTerms.form.fields.priceTypeCode')"
                    :error="!!errors.priceTypeCode"
                    :options="[
                        { value: '', label: t('specialTerms.form.selectPriceType') },
                        ...priceTypeChoices,
                    ]"
                />
            </div>
        </MvFormField>
        <SpecialTermsSteps
            v-if="form.benefitType === 'additional-discount'"
            v-model:form="form"
            :error="errors.ladder"
            :template="template"
        />
        <MvFormField
            v-if="fixed && !priceRule.hidden"
            :required="priceRule.required"
            :label="t('specialTerms.benefit.price', { currency: form.currencyCode })"
            :error="message(errors.fixedPrice)"
        >
            <div :id="fieldId('fixedPrice')">
                <MvInput
                    v-model="form.fixedPrice"
                    size="sm"
                    inputmode="decimal"
                    data-testid="special-terms-fixed-price"
                    :error="!!errors.fixedPrice"
                    :disabled="priceRule.locked"
                />
                <TemplateRangeHint :state="priceRule" />
            </div>
        </MvFormField>
        <MvFormField
            v-else-if="!fixed && !percentRule.hidden && !usesSteps(form)"
            :required="percentRule.required"
            :label="t(PERCENT_LABELS[form.benefitType] ?? 'specialTerms.form.fields.percent')"
            :error="message(errors.percent)"
        >
            <div :id="fieldId('percent')">
                <MvInput
                    v-model="form.percent"
                    size="sm"
                    inputmode="numeric"
                    :error="!!errors.percent"
                    :disabled="percentRule.locked"
                />
                <TemplateRangeHint :state="percentRule" />
            </div>
        </MvFormField>
    </div>
</template>

<style scoped>
.special-terms-benefit {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
}

.special-terms-benefit__wide {
    grid-column: 1 / -1;
    min-width: 0;
}

.special-terms-benefit__hint {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--app-text-grey);
}

@media (max-width: 640px) {
    .special-terms-benefit {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
