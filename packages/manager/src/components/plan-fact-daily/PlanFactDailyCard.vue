<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel, MvSelect } from '@mivend/ui-kit';
import { usePlanFactDaily } from '../../composables/usePlanFactDaily';
import PlanFactDailyBody from './PlanFactDailyBody.vue';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const { card, loading, failed, lineId } = usePlanFactDaily(() => props.administratorId);

const options = computed(() =>
    (card.value?.lines ?? []).map(line => ({
        value: line.lineId,
        label: t(
            line.brands.length ? 'planFactDaily.lineOptionBrands' : 'planFactDaily.lineOption',
            {
                name: line.name,
                brands: line.brands.join(', '),
                number: line.planNumber,
            },
        ),
    })),
);
const chosen = computed({
    get: () => card.value?.lineId ?? '',
    set: (value: string) => (lineId.value = value),
});
</script>

<template>
    <MvPanel :title="t('planFactDaily.title')" data-testid="plan-fact-daily">
        <template v-if="options.length > 1" #header-actions>
            <MvSelect v-model="chosen" :options="options" :title="t('planFactDaily.line')" />
        </template>
        <PlanFactDailyBody :card="card" :loading="loading" :failed="failed" />
    </MvPanel>
</template>
