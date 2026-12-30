<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput } from '@mivend/ui-kit';
import type { MarketingFormState } from '../../composables/useMarketingForm';
import { MAX_GOAL_LENGTH } from '../../utils/marketingBudget';
import type { MarketingFormField } from '../../utils/marketingFormValidation';
import RebateFundingFields from '../commercial-terms/RebateFundingFields.vue';
import TemplateRangeHint from '../document-template/TemplateRangeHint.vue';

const props = defineProps<{ state: MarketingFormState }>();
const { t } = useI18n();
const m = props.state;
const { form } = m;
const budgetRule = computed(() => m.templates.state('budget'));
const err = (field: MarketingFormField): string =>
    m.errors.value[field] ? t(`marketing.form.errors.${m.errors.value[field]}`) : '';
</script>

<template>
    <div class="marketing-goal">
        <MvFormField data-field="goal" :label="t('marketing.form.goal')" :error="err('goal')">
            <MvInput
                size="sm"
                :model-value="form.goal"
                :maxlength="MAX_GOAL_LENGTH"
                :error="!!err('goal')"
                :placeholder="t('marketing.form.goalHint')"
                @update:model-value="
                    form.goal = $event;
                    m.clearError('goal');
                "
            />
        </MvFormField>
        <MvFormField
            v-if="!budgetRule.hidden"
            data-field="budget"
            :required="budgetRule.required"
            :label="t('marketing.form.budget')"
            :error="err('budget')"
        >
            <MvInput
                size="sm"
                inputmode="decimal"
                :model-value="form.budget"
                :error="!!err('budget')"
                :disabled="budgetRule.locked"
                :placeholder="t('marketing.form.budgetHint')"
                @update:model-value="
                    form.budget = $event;
                    m.clearError('budget');
                "
            />
            <TemplateRangeHint :state="budgetRule" />
        </MvFormField>
        <MvFormField
            data-field="targetSales"
            :label="t('marketing.form.targetSales')"
            :error="err('targetSales')"
        >
            <MvInput
                size="sm"
                inputmode="decimal"
                :model-value="form.targetSales"
                :error="!!err('targetSales')"
                :placeholder="t('marketing.form.targetSalesHint')"
                @update:model-value="
                    form.targetSales = $event;
                    m.clearError('targetSales');
                "
            />
        </MvFormField>
        <div data-field="funding" class="marketing-goal__funding">
            <RebateFundingFields v-model="form" id-prefix="marketing-funding" />
        </div>
    </div>
</template>

<style scoped>
.marketing-goal {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    gap: 14px;
}

.marketing-goal__funding {
    grid-column: 1 / -1;
}

@media (max-width: 640px) {
    .marketing-goal {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
