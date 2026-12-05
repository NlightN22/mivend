<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvModal, MvNotice, MvStatusBadge } from '@mivend/ui-kit';
import type { CustomerTotal } from '../../api/customerPlanTotals';
import { useCurrency } from '../../composables/useCurrency';
import { formatDate } from '../../i18n/format';
import { monthLabel } from '../../utils/totalPeriodLabel';

defineProps<{ customer: CustomerTotal }>();
defineEmits<{ close: [] }>();
const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const money = (value: number | null): string => (value === null ? '—' : formatMinorExact(value));
const months = (values: string[]): string => values.map(monthLabel).join(', ');
</script>

<template>
    <MvModal
        :title="t('planTotals.parts.title', { customer: customer.counterpartyName })"
        :close-label="t('planTotals.parts.close')"
        @close="$emit('close')"
    >
        <div class="plan-total-parts">
            <div class="plan-total-parts__total">
                <span>{{ t('planTotals.columns.total') }}</span>
                <strong>{{ money(customer.total) }}</strong>
            </div>
            <MvNotice v-if="customer.otherTerritory" variant="info">{{
                t('planTotals.parts.otherTerritory')
            }}</MvNotice>
            <p v-if="customer.uncoveredMonths.length" class="plan-total-parts__months">
                {{ t('planTotals.parts.uncovered', { months: months(customer.uncoveredMonths) }) }}
            </p>
            <section
                v-for="part in customer.parts"
                :key="part.territoryId"
                class="plan-total-parts__part"
            >
                <div class="plan-total-parts__head">
                    <RouterLink
                        class="plan-total-parts__link"
                        :to="`/territories/${part.territoryId}?tab=plan`"
                    >
                        {{ part.territoryName }}
                    </RouterLink>
                    <strong>{{ money(part.amount) }}</strong>
                </div>
                <div class="plan-total-parts__meta">
                    {{ t(`planTotals.type.${part.territoryType}`) }} · {{ part.channelName }}
                </div>
                <p v-if="part.plans.length === 0" class="plan-total-parts__months">
                    {{ t('planTotals.parts.noPlan') }}
                </p>
                <p v-else-if="part.uncoveredMonths.length" class="plan-total-parts__months">
                    {{ t('planTotals.parts.uncovered', { months: months(part.uncoveredMonths) }) }}
                </p>
                <ul class="plan-total-parts__plans">
                    <li v-for="plan in part.plans" :key="plan.planId">
                        <span>
                            № {{ plan.number }} · {{ formatDate(plan.periodStart) }} –
                            {{ formatDate(plan.periodEnd) }}
                        </span>
                        <span>{{ money(plan.amount) }}</span>
                        <MvStatusBadge
                            :variant="plan.state === 'counted' ? 'success' : 'neutral'"
                            >{{ t(`planTotals.state.${plan.state}`) }}</MvStatusBadge
                        >
                    </li>
                </ul>
            </section>
        </div>
    </MvModal>
</template>

<style scoped>
.plan-total-parts {
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow-y: auto;
}

.plan-total-parts__total,
.plan-total-parts__head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
}

.plan-total-parts__link {
    color: var(--el-color-primary);
    font-weight: 700;
    text-decoration: none;
}

.plan-total-parts__part {
    border-top: 1px solid var(--app-nav-border);
    padding-top: 10px;
}

.plan-total-parts__meta,
.plan-total-parts__months {
    margin: 4px 0 0;
    color: var(--app-text-body2);
    font-size: 13px;
}

.plan-total-parts__plans {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 13px;
}

.plan-total-parts__plans li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
}
</style>
