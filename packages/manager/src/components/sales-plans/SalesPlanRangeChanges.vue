<script setup lang="ts">
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvNotice, MvPanel } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useCurrency } from '../../composables/useCurrency';
import type { SalesPlanRangeChange, SalesPlanRangeSuggestion } from '../../api/salesPlans';
import SalesPlanRangeDismiss from './SalesPlanRangeDismiss.vue';

defineProps<{
    changes: SalesPlanRangeChange[];
    tooMany: boolean;
    suggestions: SalesPlanRangeSuggestion[];
    ticked: string[];
    busy: boolean;
    // A draft being written ticks the changes off; without one they can only be dismissed.
    acknowledging: boolean;
    planId: string;
}>();
const emit = defineEmits<{
    toggle: [id: string, on: boolean];
    apply: [lineId: string, minor: number];
    dismissed: [];
}>();

const { t } = useI18n();
const { formatMinorExact } = useCurrency();

const changeText = (change: SalesPlanRangeChange): string =>
    t(
        'salesPlans.rangeChanges.line',
        {
            n: change.products,
            date: formatDate(change.effectiveFrom),
            customers: t(
                'salesPlans.rangeChanges.lineCustomers',
                { n: change.customers },
                change.customers,
            ),
            territory: change.productTerritoryName,
        },
        change.products,
    );
</script>

<template>
    <MvPanel :title="t('salesPlans.rangeChanges.title')">
        <MvNotice v-if="tooMany" variant="warning">{{
            t('salesPlans.rangeChanges.tooMany')
        }}</MvNotice>
        <MvNotice v-else variant="warning">{{
            t(`salesPlans.rangeChanges.${acknowledging ? 'intro' : 'introReview'}`)
        }}</MvNotice>
        <ul class="range-changes">
            <li v-for="change in changes" :key="change.id" class="range-changes__change">
                <MvCheckbox
                    v-if="acknowledging"
                    multiline
                    :model-value="ticked.includes(change.id)"
                    @update:model-value="emit('toggle', change.id, $event)"
                >
                    <span class="range-changes__text">
                        {{ changeText(change) }}
                        <span class="range-changes__sr-only">{{
                            t('salesPlans.rangeChanges.taken')
                        }}</span>
                    </span>
                </MvCheckbox>
                <span v-else class="range-changes__text">{{ changeText(change) }}</span>
                <SalesPlanRangeDismiss
                    v-if="change.canDismiss"
                    class="range-changes__dismiss"
                    :plan-id="planId"
                    :change-id="change.id"
                    :text="changeText(change)"
                    @dismissed="emit('dismissed')"
                />
            </li>
        </ul>
        <template v-if="suggestions.length">
            <h3 class="range-changes__subtitle">{{ t('salesPlans.rangeChanges.suggestions') }}</h3>
            <p class="range-changes__hint">{{ t('salesPlans.rangeChanges.suggestionHint') }}</p>
            <ul class="range-changes">
                <li v-for="hint in suggestions" :key="hint.lineId">
                    <span>{{
                        t('salesPlans.rangeChanges.suggestion', {
                            customer: subjectLabel(hint),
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
.range-changes .range-changes__change {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
}
.range-changes__change > * {
    padding: 10px 12px;
}
.range-changes__change > .range-changes__dismiss {
    justify-self: start;
    margin: 0 12px 10px;
    padding: 0;
}
.range-changes__text {
    min-width: 0;
    overflow-wrap: anywhere;
}
.range-changes__sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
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
