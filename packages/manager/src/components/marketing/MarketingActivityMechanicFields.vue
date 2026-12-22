<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvNotice, MvSelect } from '@mivend/ui-kit';
import type { MarketingFormState } from '../../composables/useMarketingForm';
import TemplateRangeHint from '../document-template/TemplateRangeHint.vue';
import FixedPriceFields from './FixedPriceFields.vue';
import GiftBundleFields from './GiftBundleFields.vue';
import LadderFields from './LadderFields.vue';
import MarketingExtraMechanics from './MarketingExtraMechanics.vue';

const props = defineProps<{ state: MarketingFormState }>();
const { t } = useI18n();
const m = props.state;
const { form } = m;
const percentRule = computed(() => m.templates.state('discountPercent'));
const error = computed(() =>
    m.errors.value.ladder ? t(`marketing.form.errors.${m.errors.value.ladder}`) : '',
);
const quantityError = computed(() =>
    m.errors.value.quantityMechanic
        ? t(`marketing.form.errors.${m.errors.value.quantityMechanic}`)
        : '',
);
</script>

<template>
    <MvNotice v-if="m.quantityLocked.value" variant="info" data-testid="quantity-locked">
        {{ t('marketing.form.quantityLocked') }}
    </MvNotice>
    <MvFormField v-if="m.mechanics.value.length > 1" :label="t('marketing.form.mechanic')">
        <MvSelect
            data-testid="marketing-mechanic"
            :model-value="form.benefitType"
            :options="
                m.mechanics.value.map(value => ({
                    value,
                    label: t(`marketing.form.mechanics.${value}`),
                }))
            "
            @update:model-value="m.pickMechanic"
        />
    </MvFormField>

    <div v-if="form.benefitType === 'ladder'" class="mechanic-fields" data-field="ladder">
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
        <LadderFields
            id-prefix="marketing-ladder"
            :ladder="form.ladder"
            :errors="m.stepErrors.value"
            :disabled="m.ladderLocked.value"
        />
        <TemplateRangeHint :state="percentRule" />
    </div>

    <div v-if="m.quantityKind.value" class="mechanic-fields" data-field="quantityMechanic">
        <MvNotice v-if="quantityError" variant="error">{{ quantityError }}</MvNotice>
        <GiftBundleFields :kind="m.quantityKind.value" :gift="form.gift" :bundle="form.bundle" />
    </div>
    <div
        v-if="form.benefitType === 'fixed-price'"
        class="mechanic-fields"
        data-field="quantityMechanic"
    >
        <MvNotice v-if="quantityError" variant="error">{{ quantityError }}</MvNotice>
        <FixedPriceFields v-model:price="form.fixedPrice" v-model:product-ids="form.productIds" />
    </div>
    <MarketingExtraMechanics
        v-if="!m.templates.options.value.required && !m.templates.selected.value"
        :extras="form.extras"
        :facets="m.facets.value"
    />
</template>

<style scoped>
.mechanic-fields {
    display: grid;
    gap: 10px;
}
</style>
