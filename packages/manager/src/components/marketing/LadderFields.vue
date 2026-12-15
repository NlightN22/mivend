<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvSelect } from '@mivend/ui-kit';
import { useCurrency } from '../../composables/useCurrency';
import {
    LADDER_METRICS,
    MAX_LADDER_STEPS,
    type LadderError,
    type LadderForm,
} from '../../utils/ladderForm';
import RebateScaleEditor from '../commercial-terms/RebateScaleEditor.vue';

const props = defineProps<{
    ladder: LadderForm;
    errors?: Record<string, LadderError>;
    disabled?: boolean;
    idPrefix: string;
    hideLegend?: boolean;
}>();
const { t } = useI18n();
const { currencyCode } = useCurrency();

const errorOf = (field: string): string => {
    const code = props.errors?.[field];
    return code ? t(`marketing.ladder.errors.${code}`) : '';
};

function add(): void {
    props.ladder.steps.push({ threshold: '', rate: '' });
}
function remove(index: number): void {
    props.ladder.steps.splice(index, 1);
}
</script>

<template>
    <div class="ladder-fields" data-testid="ladder-fields">
        <MvFormField :label="t('marketing.ladder.metric')">
            <MvSelect
                :model-value="ladder.metric"
                :disabled="disabled"
                :options="
                    LADDER_METRICS.map(m => ({
                        value: m,
                        label: t(`marketing.ladder.metrics.${m}`),
                    }))
                "
                @update:model-value="ladder.metric = $event"
            />
        </MvFormField>
        <RebateScaleEditor
            :steps="ladder.steps"
            :currency="currencyCode ?? ''"
            :field-id="field => `${idPrefix}-${field}`"
            :error-of="errorOf"
            :warning-of="() => ''"
            :disabled="disabled"
            :max-steps="MAX_LADDER_STEPS"
            compact
            :labels="{
                legend: hideLegend ? '' : t('marketing.ladder.scale'),
                hint: t(`marketing.ladder.hint.${ladder.metric}`, { currency: currencyCode ?? '' }),
                threshold: t(`marketing.ladder.from.${ladder.metric}`),
                rate: t('marketing.ladder.percent'),
            }"
            @add="add"
            @remove="remove"
        />
    </div>
</template>

<style scoped>
.ladder-fields {
    display: flex;
    flex-direction: column;
    gap: 10px;
}
</style>
