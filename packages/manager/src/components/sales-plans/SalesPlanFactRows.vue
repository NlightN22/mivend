<script setup lang="ts">
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import SalesPlanCountFact from './SalesPlanCountFact.vue';
import SalesPlanRowToggle from './SalesPlanRowToggle.vue';
import { useLineAmounts } from '../../composables/useLineAmounts';
import { drillRows, type SalesPlanFactDrill } from '../../composables/useSalesPlanFactDrill';
import {
    SALES_PLAN_KIND_VARIANT,
    type FactCoverage,
    type SalesPlanFactMonth,
    type SalesPlanLine,
} from '../../api/salesPlans';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { planAttainment } from '../../utils/salesPlanAttainment';

export interface FactFigures {
    fact: number | null;
    gap: number | null;
    unavailableReason: string | null;
    coverage?: FactCoverage | null;
    factMonth?: string | null;
    factBase?: number | null;
    months?: SalesPlanFactMonth[] | null;
}

const props = defineProps<{
    planId: string;
    line: SalesPlanLine;
    figures: FactFigures & { plan: number };
    // Null: the table does not open lines (a territory plan lists its partners on their own tab).
    drill: SalesPlanFactDrill | null;
    count: boolean;
    weight?: boolean;
    points?: boolean;
    ended?: boolean;
}>();

const { t } = useI18n();
const amounts = useLineAmounts(
    () => props.count,
    () => props.weight ?? false,
);

const money = (value: number | null | undefined): string =>
    value === null || value === undefined
        ? t('salesPlans.fact.unavailable')
        : amounts.show(Number(value));
// A missing fact says why in words, never a bare zero or dash.
const factText = (figures: FactFigures | null): string =>
    figures && figures.fact !== null
        ? money(figures.fact)
        : t(factReasonKey(figures?.unavailableReason ?? null));

// Gross profit counts only lines with a cost; the rest are told, never counted as zero.
const coverageText = (c: FactCoverage): string =>
    t(c.linesEstimated > 0 ? 'salesPlans.fact.coverageEstimated' : 'salesPlans.fact.coverage', {
        withCost: c.linesWithCost,
        total: c.linesTotal,
        estimated: c.linesEstimated,
    });

const rows = computed(() => [
    { type: 'line' as const, depth: 0, line: props.line, figures: props.figures },
    ...(props.drill ? drillRows(props.drill.nodes, props.line.id) : []).map(row =>
        row.type === 'line'
            ? {
                  type: 'line' as const,
                  depth: row.depth,
                  line: row.child.line,
                  figures: {
                      plan: Number(row.child.line.amount),
                      fact: row.child.fact?.fact ?? null,
                      gap: row.child.fact?.gap ?? null,
                      unavailableReason: row.child.fact?.unavailableReason ?? null,
                      coverage: row.child.fact?.coverage ?? null,
                      factMonth: null,
                      factBase: null,
                      months: null,
                  },
              }
            : row,
    ),
]);
</script>

<template>
    <template v-for="row in rows">
        <tr v-if="row.type === 'line'" :key="row.line.id">
            <td class="sales-plan-fact__subject" :style="{ '--depth': row.depth }">
                <div class="sales-plan-fact__name">
                    <template v-if="drill">
                        <SalesPlanRowToggle
                            v-if="row.line.kind !== 'partner'"
                            :expanded="drill.nodes.get(row.line.id)?.open ?? false"
                            @toggle="drill.toggle(row.line.id)"
                        />
                        <span v-else class="sales-plan-fact__spacer" />
                        <MvStatusBadge :variant="SALES_PLAN_KIND_VARIANT[row.line.kind]">{{
                            t(`salesPlans.lines.kind.${row.line.kind}`)
                        }}</MvStatusBadge>
                    </template>
                    <span>{{ subjectLabel(row.line) }}</span>
                </div>
            </td>
            <td class="sales-plan-fact__num">{{ money(row.figures.plan) }}</td>
            <td
                class="sales-plan-fact__num"
                :class="{ 'sales-plan-fact__reason': row.figures.fact === null }"
            >
                {{ factText(row.figures) }}
                <span v-if="row.figures.coverage" class="sales-plan-fact__coverage">{{
                    coverageText(row.figures.coverage)
                }}</span>
                <SalesPlanCountFact
                    v-if="count && row.figures.months"
                    :plan-id="planId"
                    :line-id="row.line.id"
                    :kpi-code="row.line.metric"
                    :month="row.figures.factMonth ?? null"
                    :base="row.figures.factBase ?? null"
                    :points="points"
                    :fact="row.figures.fact"
                    :months="row.figures.months"
                />
            </td>
            <td class="sales-plan-fact__num">{{ money(row.figures.gap) }}</td>
            <td class="sales-plan-fact__num">
                <template
                    v-for="a in [
                        planAttainment(row.figures.plan, row.figures.fact, ended ?? false),
                    ]"
                    :key="row.line.id"
                >
                    <template v-if="a">
                        {{ a.percent }}%
                        <MvStatusBadge
                            v-if="a.verdict"
                            :variant="a.verdict === 'fulfilled' ? 'success' : 'warning'"
                            >{{ t(`salesPlans.fact.${a.verdict}`) }}</MvStatusBadge
                        >
                    </template>
                </template>
            </td>
        </tr>
        <tr v-else :key="`state:${row.parentId}`">
            <td colspan="5" class="sales-plan-fact__subject" :style="{ '--depth': row.depth }">
                <div class="sales-plan-fact__name">
                    <MvSkeleton v-if="row.node.loading" />
                    <template v-else-if="row.node.failed">
                        <span>{{ t('salesPlans.lines.loadMoreFailed') }}</span>
                        <MvButton variant="ghost" size="sm" @click="drill?.load(row.parentId)">{{
                            t('salesPlans.lines.retry')
                        }}</MvButton>
                    </template>
                    <MvButton
                        v-else-if="row.node.hasMore"
                        variant="ghost"
                        size="sm"
                        @click="drill?.load(row.parentId)"
                        >{{ t('salesPlans.lines.loadMore') }}</MvButton
                    >
                    <span v-else>{{ t('salesPlans.fact.noLinesBelow') }}</span>
                </div>
            </td>
        </tr>
    </template>
</template>

<style scoped>
td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-fact__subject {
    --indent: 16px;
    min-width: 180px;
}
.sales-plan-fact__name {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    padding-left: calc(var(--depth) * var(--indent));
}
.sales-plan-fact__spacer {
    flex: none;
    width: 24px;
}
.sales-plan-fact__num {
    text-align: right;
    white-space: nowrap;
}
.sales-plan-fact__coverage {
    display: block;
    white-space: normal;
    font-size: 12px;
    color: var(--app-text-grey);
}
.sales-plan-fact__reason {
    white-space: normal;
    min-width: 220px;
    max-width: 320px;
    color: var(--app-text-grey);
}
@media (max-width: 800px) {
    .sales-plan-fact__subject {
        --indent: 10px;
    }
}
</style>
