<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import { BASE_PERIODS, type GrowthForm } from '../../utils/rebateGrowth';

defineProps<{
    growth: GrowthForm;
    currency: string;
    fieldId: (field: string) => string;
    errorOf: (field: string) => string;
    disabled?: boolean;
}>();
const { t } = useI18n();
const periods = computed(() =>
    BASE_PERIODS.map(value => ({ value, label: t(`rebateGrowth.basePeriod.${value}`) })),
);
</script>

<template>
    <div class="growth-editor" data-testid="rebate-growth-editor">
        <p class="growth-editor__hint">{{ t('rebateGrowth.hint') }}</p>
        <MvFormField
            :id="fieldId('growthBasePeriod')"
            :label="t('rebateGrowth.compareWith')"
            :error="errorOf('growthBasePeriod')"
            required
        >
            <MvSelect
                v-model="growth.basePeriod"
                :error="!!errorOf('growthBasePeriod')"
                :options="periods"
                :disabled="disabled"
            />
        </MvFormField>
        <MvFormField
            :id="fieldId('growthMinimumBase')"
            :label="t('rebateGrowth.minimumBase', { currency })"
            :error="errorOf('growthMinimumBase')"
        >
            <MvInput
                v-model="growth.minimumBase"
                inputmode="decimal"
                :error="!!errorOf('growthMinimumBase')"
                :disabled="disabled"
            />
        </MvFormField>
        <p class="growth-editor__hint">{{ t('rebateGrowth.minimumHint') }}</p>
    </div>
</template>

<style scoped>
.growth-editor {
    display: grid;
    gap: 8px;
}

.growth-editor__hint {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
