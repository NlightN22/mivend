<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { formatKilograms } from '../../utils/salesPlanWeight';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvStatusBadge, useLatestRequest } from '@mivend/ui-kit';
import {
    fetchFrozenPartners,
    fetchLineFacts,
    type FrozenPartner,
    type LineFact,
} from '../../api/salesPlanFrozen';
import { useFrozenList } from '../../composables/useFrozenList';
import { usePlanPartnerTotals, type PlanPeriod } from '../../composables/usePlanPartnerTotals';
import PlanTotalPartsDialog from '../plan-totals/PlanTotalPartsDialog.vue';
import { useCurrency } from '../../composables/useCurrency';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { customerRowFigures } from '../../utils/salesPlanRowFact';
import CycleWindowCell from '../cycle-windows/CycleWindowCell.vue';
import { fetchCycleWindows, type CycleWindow } from '../../api/cycleWindows';
import SalesPlanFrozenTable from './SalesPlanFrozenTable.vue';
import { buildFrozenPartnerColumns } from './salesPlanFrozenColumns';

const props = defineProps<{
    versionId: string;
    metric: string;
    // The plan period and basis the consolidated total is read for; null without the rights.
    totalPeriod: PlanPeriod | null;
    // A count KPI: the partners are its total base, without targets or facts of their own.
    count: boolean;
    weight?: boolean;
    // A territory plan: the partner lines open a cycle window of this territory.
    cycle?: { territoryId: string; planMonth: string; draft: boolean } | null;
}>();
const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const withTotal = props.totalPeriod !== null && !props.count;
const columns = buildFrozenPartnerColumns(withTotal, props.count, Boolean(props.cycle));
const list = useFrozenList({
    urlPrefix: 'fc',
    columns,
    key: () => `${props.versionId}:${props.metric}`,
    load: request => fetchFrozenPartners(props.versionId, props.metric, request),
});

const items = computed<FrozenPartner[]>(() => list.result.value?.items ?? []);
const facts = ref(new Map<string, LineFact>());
const factFailed = ref(false);
const { run: runFacts } = useLatestRequest(
    async () => {
        const ids = items.value.flatMap(c => (c.lineId ? [c.lineId] : []));
        if (ids.length === 0) return [];
        try {
            return await fetchLineFacts(props.versionId, ids);
        } catch (e) {
            console.warn('[sales-plans] could not load the fact of the partners:', e);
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

const windows = ref<CycleWindow[]>([]);
async function loadWindows(): Promise<void> {
    if (!props.cycle) return;
    try {
        windows.value = await fetchCycleWindows({ territoryId: props.cycle.territoryId });
    } catch (e) {
        console.warn('[sales-plans] could not load the cycle windows:', e);
    }
}
void loadWindows();
const windowOf = (partnerId: string | null): CycleWindow | null =>
    windows.value.find(w => w.partnerId === partnerId && w.metric === props.metric) ?? null;

const linesWithoutVat = computed(() => [...facts.value.values()].some(f => f.linesWithoutVat));

const totals = usePlanPartnerTotals(
    () => (withTotal ? { ...props.totalPeriod!, metric: props.metric } : null),
    () => items.value.flatMap(c => (c.partnerId ? [c.partnerId] : [])),
);

const money = (value: unknown): string =>
    value === null || value === undefined
        ? '—'
        : props.weight
          ? formatKilograms(Number(value))
          : formatMinorExact(Number(value));
const rows = computed(() =>
    items.value.map(c => {
        const fact = c.lineId ? facts.value.get(c.lineId) : undefined;
        const figures = customerRowFigures(c.amount, fact?.fact);
        return {
            id: c.id,
            partner: c.partnerName ?? t('salesPlanFrozen.partners.hidden'),
            partnerId: c.partnerId,
            membership: c.member ? 'member' : 'added',
            amount: money(c.amount),
            proposal: money(c.proposalAmount),
            fact: money(figures.fact),
            gap: money(figures.gap),
            partnerTotal: money(totals.of(c.partnerId)?.total),
            reason: fact && fact.fact === null ? t(factReasonKey(fact.unavailableReason)) : null,
        };
    }),
);
type Row = (typeof rows.value)[number];
</script>

<template>
    <MvNotice v-if="count" variant="info">{{ t('salesPlanCount.customersNote') }}</MvNotice>
    <MvNotice v-if="(list.result.value?.hiddenPartners ?? 0) > 0" variant="info">{{
        t('salesPlanFrozen.partners.hiddenCount', { n: list.result.value?.hiddenPartners })
    }}</MvNotice>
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
        :views-key="count ? 'sales-plan-frozen-base' : 'sales-plan-frozen-partners'"
        :search-placeholder="t('salesPlanFrozen.partners.search')"
        :empty-text="t('salesPlanFrozen.partners.empty')"
    >
        <template #cell-partner="{ data }">
            <RouterLink
                v-if="(data as Row).partnerId"
                class="mv-cell-id mv-cell-link"
                :to="`/partners/${(data as Row).partnerId}`"
                >{{ (data as Row).partner }}</RouterLink
            >
            <template v-else>{{ (data as Row).partner }}</template>
        </template>
        <template #cell-membership="{ data }">
            <MvStatusBadge :variant="(data as Row).membership === 'member' ? 'neutral' : 'info'">{{
                t(`salesPlanFrozen.membership.${(data as Row).membership}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-fact="{ data }">
            <span :title="(data as Row).reason ?? undefined">{{ (data as Row).fact }}</span>
        </template>
        <template v-if="cycle" #cell-cycle="{ data }">
            <CycleWindowCell
                v-if="(data as Row).partnerId"
                :territory-id="cycle.territoryId"
                :partner-id="(data as Row).partnerId!"
                :partner-name="(data as Row).partner"
                :metric="metric"
                :plan-month="cycle.planMonth"
                :existing="windowOf((data as Row).partnerId)"
                :draft="cycle.draft"
                @saved="loadWindows"
            />
        </template>
        <template #cell-partnerTotal="{ data }">
            <button
                v-if="totals.of((data as Row).partnerId)"
                type="button"
                class="mv-cell-link plan-partner-total"
                @click.stop="totals.open((data as Row).partnerId)"
            >
                {{ (data as Row).partnerTotal }}
            </button>
            <template v-else>—</template>
        </template>
    </SalesPlanFrozenTable>
    <PlanTotalPartsDialog
        v-if="totals.opened.value"
        :partner="totals.opened.value"
        @close="totals.close"
    />
</template>

<style scoped>
.plan-partner-total {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    cursor: pointer;
    color: var(--el-color-primary);
}
</style>
