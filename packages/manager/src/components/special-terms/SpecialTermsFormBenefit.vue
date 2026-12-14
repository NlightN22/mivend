<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import { fieldId } from '../../composables/useSpecialTermsForm';
import type { FacetOption } from '../../api/discounts';
import type { SpecialTermsErrors, SpecialTermsFormState } from './specialTermsForm';

const props = defineProps<{
    errors: SpecialTermsErrors;
    priceTypes: string[];
    facets: FacetOption[];
}>();
const form = defineModel<SpecialTermsFormState>('form', { required: true });
const { t } = useI18n();

const message = (key: string | undefined): string | undefined =>
    key ? t(`specialTerms.form.errors.${key}`) : undefined;

const values = computed(
    () => props.facets.find(f => f.code === form.value.facetCode)?.values ?? [],
);

function setFacet(code: string): void {
    form.value.facetCode = code;
    form.value.facetValueCode = '';
}
</script>

<template>
    <div class="special-terms-benefit">
        <MvFormField :label="t('specialTerms.form.fields.productGroup')">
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
        <MvFormField v-if="values.length" :label="t('specialTerms.form.fields.value')">
            <MvSelect
                v-model="form.facetValueCode"
                :title="t('specialTerms.form.fields.value')"
                :options="[
                    { value: '', label: t('specialTerms.form.anyValue') },
                    ...values.map(v => ({ value: v.code, label: v.name })),
                ]"
            />
        </MvFormField>
        <MvFormField
            :label="t('specialTerms.form.fields.priceTypeCode')"
            :error="message(errors.priceTypeCode)"
        >
            <div :id="fieldId('priceTypeCode')">
                <MvSelect
                    v-model="form.priceTypeCode"
                    :title="t('specialTerms.form.fields.priceTypeCode')"
                    :error="!!errors.priceTypeCode"
                    :options="[
                        { value: '', label: t('specialTerms.form.selectPriceType') },
                        ...priceTypes.map(p => ({ value: p, label: p })),
                    ]"
                />
            </div>
        </MvFormField>
        <MvFormField
            :label="t('specialTerms.form.fields.percent')"
            :error="message(errors.percent)"
        >
            <div :id="fieldId('percent')">
                <MvInput
                    v-model="form.percent"
                    size="sm"
                    inputmode="numeric"
                    :error="!!errors.percent"
                />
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

@media (max-width: 640px) {
    .special-terms-benefit {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
