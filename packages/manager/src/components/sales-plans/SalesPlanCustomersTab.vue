<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvStatusBadge, useLatestRequest } from '@mivend/ui-kit';
import {
    fetchFrozenCustomers,
    fetchLineFacts,
    type FrozenCustomer,
    type LineFact,
} from '../../api/salesPlanFrozen';
import { useFrozenList } from '../../composables/useFrozenList';
import { usePlanCustomerTotals, type PlanPeriod } from '../../composables/usePlanCustomerTotals';
import PlanTotalPartsDialog from '../plan-totals/PlanTotalPartsDialog.vue';
import { useCurrency } from '../../composables/useCurrency';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { customerRowFigures } from '../../utils/salesPlanRowFact';
import SalesPlanFrozenTable from './SalesPlanFrozenTable.vue';
import { buildFrozenCustomerColumns } from './salesPlanFrozenColumns';

const props = defineProps<{
    versionId: string;
    metric: string;
    // The plan period and basis the consolidated customer total is read for; null without the rights.
    totalPeriod: PlanPeriod | null;
    // A count KPI: the customers are its total base, without targets or facts of their own.
    count: boolean;
}>();
const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const withTotal = props.totalPeriod !== null && !props.count;
const columns = buildFrozenCustomerColumns(withTotal, props.count);
const list = useFrozenList({
    urlPrefix: 'fc',
    columns,
    key: () => `${props.versionId}:${props.metric}`,
    load: request => fetchFrozenCustomers(props.versionId, props.metric, request),
});

const items = computed<FrozenCustomer[]>(() => list.result.value?.items ?? []);
const facts = ref(new Map<string, LineFact>());
const factFailed = ref(false);
const { run: runFacts } = useLatestRequest(
    async () => {
        const ids = items.value.flatMap(c => (c.lineId ? [c.lineId] : []));
        if (ids.length === 0) return [];
        try {
            return await fetchLineFacts(props.versionId, ids);
        } catch (e) {
            console.warn('[sales-plans] could not load the fact of the customers:', e);
            return null;
        }
    },
    rows => {
        factFailed.value = rows === null;
        facts.value = new Map((rows ?? []).map(r => [r.lineId, r]));
    },
);
watch(items, () => {
    facts.value = new Map();
    void runFacts();
});

const linesWithoutVat = computed(() => [...facts.value.values()].some(f => f.linesWithoutVat));

const totals = usePlanCustomerTotals(
    () => (withTotal ? { ...props.totalPeriod!, metric: props.metric } : null),
    () => items.value.flatMap(c => (c.customerId ? [c.customerId] : [])),
);

const money = (value: unknown): string =>
    value === null || value === undefined ? '—' : formatMinorExact(Number(value));
const rows = computed(() =>
    items.value.map(c => {
        const fact = c.lineId ? facts.value.get(c.lineId) : undefined;
        const figures = customerRowFigures(c.amount, fact?.fact);
        return {
            id: c.id,
            customer: c.customerName ?? c.id,
            customerId: c.customerId,
            membership: c.member ? 'member' : 'added',
            amount: money(c.amount),
            proposal: money(c.proposalAmount),
            fact: money(figures.fact),
            gap: money(figures.gap),
            customerTotal: money(totals.of(c.customerId)?.total),
            reason: fact && fact.fact === null ? t(factReasonKey(fact.unavailableReason)) : null,
        };
    }),
);
type Row = (typeof rows.value)[number];
</script>

<template>
    <MvNotice v-if="count" variant="info">{{ t('salesPlanCount.customersNote') }}</MvNotice>
    <MvNotice v-if="factFailed" variant="warning">{{ t('salesPlanFrozen.factFailed') }}</MvNotice>
    <MvNotice v-if="linesWithoutVat" variant="info">{{
        t('salesPlans.fact.linesWithoutVat')
    }}</MvNotice>
    <MvNotice v-if="totals.failed.value" variant="warning">{{
        t('planTotals.tabFailed')
    }}</MvNotice>
    <SalesPlanFrozenTable
        :state="list"
        :columns="columns"
        :rows="rows"
        :total-items="list.result.value?.totalItems ?? 0"
        :views-key="count ? 'sales-plan-frozen-base' : 'sales-plan-frozen-customers'"
        :search-placeholder="t('salesPlanFrozen.customers.search')"
        :empty-text="t('salesPlanFrozen.customers.empty')"
    >
        <template #cell-customer="{ data }">
            <RouterLink
                v-if="(data as Row).customerId"
                class="mv-cell-id mv-cell-link"
                :to="`/customers/${(data as Row).customerId}`"
                >{{ (data as Row).customer }}</RouterLink
            >
            <template v-else>{{ (data as Row).customer }}</template>
        </template>
        <template #cell-membership="{ data }">
            <MvStatusBadge :variant="(data as Row).membership === 'member' ? 'neutral' : 'info'">{{
                t(`salesPlanFrozen.membership.${(data as Row).membership}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-fact="{ data }">
            <span :title="(data as Row).reason ?? undefined">{{ (data as Row).fact }}</span>
        </template>
        <template #cell-customerTotal="{ data }">
            <button
                v-if="totals.of((data as Row).customerId)"
                type="button"
                class="mv-cell-link plan-customer-total"
                @click.stop="totals.open((data as Row).customerId)"
            >
                {{ (data as Row).customerTotal }}
            </button>
            <template v-else>—</template>
        </template>
    </SalesPlanFrozenTable>
    <PlanTotalPartsDialog
        v-if="totals.opened.value"
        :customer="totals.opened.value"
        @close="totals.close"
    />
</template>

<style scoped>
.plan-customer-total {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    cursor: pointer;
    color: var(--el-color-primary);
}
</style>
