<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvNotice, MvPanel } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useCurrency } from '../../composables/useCurrency';
import type { SalesPlanRangeChange, SalesPlanRangeSuggestion } from '../../api/salesPlans';

defineProps<{
    changes: SalesPlanRangeChange[];
    tooMany: boolean;
    suggestions: SalesPlanRangeSuggestion[];
    ticked: string[];
    busy: boolean;
}>();
const emit = defineEmits<{
    toggle: [id: string, on: boolean];
    apply: [lineId: string, minor: number];
}>();

const { t } = useI18n();
const { formatMinorExact } = useCurrency();
</script>

<template>
    <MvPanel :title="t('salesPlans.rangeChanges.title')">
        <MvNotice v-if="tooMany" variant="warning">{{
            t('salesPlans.rangeChanges.tooMany')
        }}</MvNotice>
        <MvNotice v-else variant="warning">{{ t('salesPlans.rangeChanges.intro') }}</MvNotice>
        <ul class="range-changes">
            <li v-for="change in changes" :key="change.id">
                <MvCheckbox
                    :model-value="ticked.includes(change.id)"
                    :label="t('salesPlans.rangeChanges.taken')"
                    @update:model-value="emit('toggle', change.id, $event)"
                />
                <span>{{
                    t('salesPlans.rangeChanges.line', {
                        date: formatDate(change.effectiveFrom),
                        products: change.products,
                        customers: change.customers,
                        territory: change.productTerritoryName,
                    })
                }}</span>
            </li>
        </ul>
        <template v-if="suggestions.length">
            <h3 class="range-changes__subtitle">{{ t('salesPlans.rangeChanges.suggestions') }}</h3>
            <p class="range-changes__hint">{{ t('salesPlans.rangeChanges.suggestionHint') }}</p>
            <ul class="range-changes">
                <li v-for="hint in suggestions" :key="hint.lineId">
                    <span>{{
                        t('salesPlans.rangeChanges.suggestion', {
                            customer: hint.subjectName ?? hint.subjectId,
                            previous: formatMinorExact(Number(hint.previousAmount)),
                            suggested: formatMinorExact(Number(hint.suggestedAmount)),
                        })
                    }}</span>
                    <MvButton
                        variant="secondary"
                        :disabled="busy"
                        @click="emit('apply', hint.lineId, Number(hint.suggestedAmount))"
                        >{{ t('salesPlans.rangeChanges.apply') }}</MvButton
                    >
                </li>
            </ul>
        </template>
    </MvPanel>
</template>

<style scoped>
.range-changes {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.range-changes li {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    color: var(--app-text-body2);
    font-size: 14px;
}
.range-changes__subtitle {
    margin: 18px 0 0;
    font-size: 15px;
}
.range-changes__hint {
    margin: 4px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
