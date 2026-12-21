<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvNotice } from '@mivend/ui-kit';
import { ASSORTMENT_METRIC, type AssortmentForm } from '../../utils/rebateAssortment';
import { GROWTH_METRIC, type GrowthForm } from '../../utils/rebateGrowth';
import { VOLUME_METRIC } from '../../utils/rebateVolume';
import { FULFILMENT_METRIC } from '../../utils/rebateFulfilment';
import type { RebateStepForm } from '../../utils/rebateDraft';
import type { FieldView } from '../../utils/templateTerms';
import RebateAssortmentEditor from './RebateAssortmentEditor.vue';
import RebateGrowthEditor from './RebateGrowthEditor.vue';
import RebateScaleEditor from './RebateScaleEditor.vue';
import TemplateHint from './TemplateHint.vue';

defineProps<{
    metric: string;
    steps: RebateStepForm[];
    assortment: AssortmentForm;
    growth?: GrowthForm;
    currency: string;
    scaleMethod?: string;
    fieldId: (field: string) => string;
    errorOf: (field: string) => string;
    warningOf: (field: string) => string;
    rate?: FieldView;
    rateHint?: string;
}>();
const emit = defineEmits<{ add: []; remove: [index: number] }>();
const { t } = useI18n();
</script>

<template>
    <MvFormField
        v-if="metric === FULFILMENT_METRIC"
        :id="fieldId('step-0-rate')"
        :label="t('rebateFulfilment.rate')"
        :error="errorOf('step-0-rate') || errorOf('scale')"
        required
    >
        <MvInput
            v-model="steps[0].rate"
            inputmode="decimal"
            :error="!!errorOf('step-0-rate')"
            :disabled="rate?.locked"
        />
        <TemplateHint :text="t('rebateFulfilment.hint')" />
        <TemplateHint :text="rateHint ? t('rebateTerms.range.rate', { range: rateHint }) : ''" />
    </MvFormField>
    <template v-else-if="metric === ASSORTMENT_METRIC">
        <RebateAssortmentEditor :assortment="assortment" :field-id="fieldId" :error-of="errorOf" />
        <MvNotice v-if="errorOf('scale')" variant="error">{{ errorOf('scale') }}</MvNotice>
        <MvNotice v-if="warningOf('scale')" variant="warning">{{ warningOf('scale') }}</MvNotice>
        <MvFormField
            v-if="!rate?.hidden"
            :id="fieldId('step-0-rate')"
            :label="t('rebateAssortment.rate')"
            :error="errorOf('step-0-rate')"
            required
        >
            <MvInput
                v-model="steps[0].rate"
                inputmode="decimal"
                :error="!!errorOf('step-0-rate')"
                :disabled="rate?.locked"
            />
            <TemplateHint
                :text="rateHint ? t('rebateTerms.range.rate', { range: rateHint }) : ''"
            />
        </MvFormField>
    </template>
    <template v-else-if="metric === GROWTH_METRIC && growth">
        <RebateGrowthEditor
            :growth="growth"
            :currency="currency"
            :field-id="fieldId"
            :error-of="errorOf"
        />
        <RebateScaleEditor
            :steps="steps"
            :currency="currency"
            :field-id="fieldId"
            :error-of="errorOf"
            :warning-of="warningOf"
            :rate="rate"
            :rate-hint="rateHint"
            :labels="{
                legend: t('rebateGrowth.scaleLegend'),
                hint: t('rebateGrowth.scaleHint'),
                threshold: t('rebateGrowth.threshold'),
                rate: t('rebateGrowth.rate'),
            }"
            @add="emit('add')"
            @remove="emit('remove', $event)"
        />
    </template>
    <RebateScaleEditor
        v-else-if="metric === VOLUME_METRIC"
        :steps="steps"
        :currency="currency"
        :field-id="fieldId"
        :error-of="errorOf"
        :warning-of="warningOf"
        :rate="rate"
        :rate-hint="rateHint"
        :labels="{
            legend: t('rebateVolume.scaleLegend'),
            hint: t('rebateVolume.scaleHint', { currency }),
            threshold: t('rebateVolume.threshold'),
            rate: t('partners.rebate.form.stepRate'),
        }"
        @add="emit('add')"
        @remove="emit('remove', $event)"
    />
    <RebateScaleEditor
        v-else
        :steps="steps"
        :currency="currency"
        :field-id="fieldId"
        :error-of="errorOf"
        :warning-of="warningOf"
        :rate="rate"
        :rate-hint="rateHint"
        :labels="
            scaleMethod === 'progressive'
                ? {
                      legend: t('partners.rebate.form.scale'),
                      hint: t('partners.rebate.form.progressiveHint', { currency }),
                      threshold: t('partners.rebate.form.stepFrom'),
                      rate: t('partners.rebate.form.stepRate'),
                  }
                : undefined
        "
        @add="emit('add')"
        @remove="emit('remove', $event)"
    />
</template>
