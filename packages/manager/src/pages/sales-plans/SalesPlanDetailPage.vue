<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvErrorState, MvFilterChips, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { usePlanPart } from '../../composables/usePlanPart';
import { useMetricKinds } from '../../composables/useMetricKinds';
import { usePlanChain, usePlanTotalPeriod } from '../../composables/usePlanChain';
import { monthOf } from '../../utils/salesMonths';
import SalesPlanAssignments from '../../components/sales-plans/SalesPlanAssignments.vue';
import SalesPlanLineNotices from '../../components/sales-plans/SalesPlanLineNotices.vue';
import { useAuthStore } from '../../stores/auth';
import { useSalesPlanCard } from '../../composables/useSalesPlanCard';
import { useSalesPlanDiff } from '../../composables/useSalesPlanDiff';
import { useSalesPlanRangeChanges } from '../../composables/useSalesPlanRangeChanges';
import { useSalesPlanEditing } from '../../composables/useSalesPlanEditing';
import { useSalesPlanParts } from '../../composables/useSalesPlanParts';
import SalesPlanParts from '../../components/sales-plans/SalesPlanParts.vue';
import ManagerCardTabs from '../../components/team/ManagerCardTabs.vue';
import SalesPlanPartnersTab from '../../components/sales-plans/SalesPlanPartnersTab.vue';
import SalesPlanProductsTab from '../../components/sales-plans/SalesPlanProductsTab.vue';
import { SALES_PLAN_TABS, useSalesPlanTab } from '../../composables/useSalesPlanTab';
import SalesPlanDropConfirm from '../../components/sales-plans/SalesPlanDropConfirm.vue';
import SalesPlanDiffPanel from '../../components/sales-plans/SalesPlanDiffPanel.vue';
import SalesPlanFactPanel from '../../components/sales-plans/SalesPlanFactPanel.vue';
import SalesPlanHeader from '../../components/sales-plans/SalesPlanHeader.vue';
import SalesPlanKpiInfo from '../../components/sales-plans/SalesPlanKpiInfo.vue';
import SalesPlanRangeChanges from '../../components/sales-plans/SalesPlanRangeChanges.vue';
import SalesPlanChangeAnswers from '../../components/sales-plans/SalesPlanChangeAnswers.vue';
import SalesPlanLineTree from '../../components/sales-plans/SalesPlanLineTree.vue';
import SalesPlanVersions from '../../components/sales-plans/SalesPlanVersions.vue';

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const id = computed(() => String(route.params.id));
const state = useSalesPlanCard(id);
const diff = useSalesPlanDiff();
// Only a territory plan froze a composition.
const composition = computed(() => Boolean(state.card.value?.plan.territoryId));
const { tab, select: selectTab } = useSalesPlanTab(() => composition.value);

const totalPeriod = usePlanTotalPeriod(
    () => state.card.value?.plan,
    () => state.version.value?.basis,
    () => authStore.hasPermission('ReadTerritories'),
);
const { isCompanyPlan, pinnedAmount } = usePlanChain(
    () => state.card.value?.plan,
    () => state.metric.value,
);

const cycle = computed(() => {
    const plan = state.card.value?.plan;
    if (!plan?.territoryId) return null;
    return {
        territoryId: String(plan.territoryId),
        planMonth: plan.periodStart.slice(0, 7) + '-01',
        draft: state.version.value?.status === 'draft',
    };
});

const tree = ref<{ reload: () => Promise<void> } | null>(null);
const editing = useSalesPlanEditing(
    () => state.version.value?.id ?? null,
    () => tree.value?.reload(),
);

const canWrite = computed(
    () =>
        state.card.value?.plan.canEditLines === true &&
        authStore.hasPermission('EditSalesPlans') &&
        state.version.value?.status === 'draft',
);
// A refresh keeps the version id, so the tables below are remounted to read the new lines.
const composed = ref(0);
const rangeChanges = useSalesPlanRangeChanges(
    () => state.card.value?.plan.id ?? null,
    () => state.version.value?.id ?? null,
    // Those who may submit see the changes without a draft too: they can dismiss them.
    () => canWrite.value || authStore.hasPermission('SubmitSalesPlans'),
);
const showRangeChanges = computed(
    () =>
        (rangeChanges.changes.value.length > 0 || rangeChanges.tooMany.value) &&
        (canWrite.value || rangeChanges.changes.value.some(change => change.canDismiss)),
);
// A new card object or a dismissal means the answered changes are read again.
const answersRevision = computed(() => [state.card.value, composed.value]);
function afterDismissal(): void {
    // The fact tables carry the range mark, so they are read again.
    composed.value += 1;
    rangeChanges.reload();
}
async function refreshComposition(confirmDrop?: string): Promise<void> {
    await state.refreshComposition(confirmDrop);
    composed.value += 1;
    rangeChanges.reload();
}
async function applySuggestion(lineId: string, minor: number): Promise<void> {
    await editing.setAmount(lineId, minor);
    rangeChanges.reload();
}
// The header speaks about the latest revision, so another opened one shows its parts in the panel only.
const parts = useSalesPlanParts(
    () => state.version.value?.id ?? null,
    () => state.card.value,
);
const onLatest = computed(
    () => state.version.value?.id === state.card.value?.plan.latestVersion.id,
);
// The sent lines are locked, so the tables are read again.
async function submit(): Promise<void> {
    await state.submit(rangeChanges.ticked.value);
    await tree.value?.reload();
}
const { metricChips, activeMetric, countMetric, weightMetric, pointsMetric } = useMetricKinds(
    () => state.kpis.value,
    () => state.metric.value,
);
const { topLines, part } = usePlanPart();
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="state.failed.value"
        :title="t('salesPlans.card.loadFailedTitle')"
        :message="t('salesPlans.card.loadFailedMessage')"
        @retry="state.reload"
    />
    <MvSkeleton v-else-if="state.loading.value && !state.card.value" />
    <div v-else-if="!state.card.value" class="sales-plan-page__not-found">
        <h1>{{ t('salesPlans.card.notFound') }}</h1>
        <RouterLink to="/sales-plans">{{ t('salesPlans.card.backToPlans') }}</RouterLink>
    </div>
    <div v-else class="sales-plan-page">
        <SalesPlanHeader
            :card="state.card.value"
            :version="state.version.value"
            :busy="state.busy.value"
            :action-error="state.actionError.value"
            :action-error-code="state.actionErrorCode.value"
            :action-overlap="state.actionOverlap.value"
            :part="part"
            @revise="state.revise"
            :submit-blocked="canWrite && !rangeChanges.allTicked.value"
            :parts-pending="onLatest && parts.pending.value"
            :nothing-to-submit="onLatest && parts.nothingToSubmit.value"
            @submit="submit"
            @withdraw="state.withdraw"
            @refresh="refreshComposition()"
            @cancelled="state.reload"
        />

        <SalesPlanDropConfirm
            v-if="state.pendingDrop.value"
            :pending="state.pendingDrop.value"
            :kpis="state.kpis.value"
            :busy="state.busy.value"
            @confirm="refreshComposition(state.pendingDrop.value.confirmation)"
            @close="state.dismissDrop"
        />

        <SalesPlanRangeChanges
            v-if="showRangeChanges"
            :acknowledging="canWrite"
            :plan-id="state.card.value.plan.id"
            :changes="rangeChanges.changes.value"
            :too-many="rangeChanges.tooMany.value"
            :suggestions="rangeChanges.suggestions.value"
            :ticked="rangeChanges.ticked.value"
            :busy="editing.saving.value"
            @toggle="rangeChanges.toggle"
            @apply="applySuggestion"
            @dismissed="afterDismissal"
        />

        <SalesPlanChangeAnswers
            v-if="composition"
            :key="state.card.value.plan.id"
            :plan-id="state.card.value.plan.id"
            :writing="canWrite"
            :revision="answersRevision"
            :policy="state.card.value.plan.compositionPolicy ?? null"
        />

        <ManagerCardTabs
            v-if="composition"
            class="sales-plan-page__tabs"
            :active="tab"
            :tabs="SALES_PLAN_TABS"
            label-prefix="salesPlanFrozen.tabs"
            @select="selectTab"
        />

        <template v-if="tab === 'partners' && state.version.value && state.metric.value">
            <MvFilterChips
                :chips="metricChips"
                :active="state.metric.value"
                @select="state.selectMetric"
            />
            <SalesPlanPartnersTab
                :key="`${composed}:${countMetric}`"
                :version-id="state.version.value.id"
                :metric="state.metric.value"
                :count="countMetric"
                :weight="weightMetric"
                :total-period="totalPeriod"
                :cycle="cycle"
            />
        </template>
        <SalesPlanProductsTab
            v-else-if="tab === 'products' && state.version.value"
            :key="composed"
            :version-id="state.version.value.id"
        />

        <!-- Kept mounted: the header reads the caller's own line from the tree. -->
        <div v-show="tab === 'lines'" class="sales-plan-page">
            <MvFilterChips
                :chips="metricChips"
                :active="state.metric.value ?? ''"
                @select="state.selectMetric"
            />

            <SalesPlanFactPanel
                v-if="state.version.value && activeMetric"
                :key="composed"
                :plan-id="state.card.value.plan.id"
                :version-id="state.version.value.id"
                :metric="activeMetric"
                :lines="topLines"
                :expandable="!composition"
                :period-end="state.card.value.plan.periodEnd"
            />

            <MvPanel :title="t('salesPlans.lines.title')">
                <SalesPlanLineNotices
                    :save-failed="editing.failed.value"
                    :error-code="editing.errorCode.value"
                    :kpis-failed="state.kpisFailed.value"
                    :pinned-amount="pinnedAmount"
                    :count="countMetric"
                    :weight="weightMetric"
                />
                <SalesPlanLineTree
                    v-if="state.version.value && state.metric.value"
                    :key="composed"
                    ref="tree"
                    :version-id="state.version.value.id"
                    :metric="state.metric.value"
                    :count="countMetric"
                    :weight="weightMetric"
                    :points="pointsMetric"
                    :pinned-amount="pinnedAmount"
                    :editing="canWrite && !editing.saving.value"
                    @edit-amount="editing.editAmount"
                    @edit-proposal="editing.editProposal"
                    @roots="topLines = $event"
                />
            </MvPanel>

            <SalesPlanAssignments
                v-if="isCompanyPlan && state.version.value"
                :key="`${state.version.value.id}:${composed}`"
                :version-id="state.version.value.id"
                :month="monthOf(state.card.value.plan.periodStart)"
                :kpis="state.kpis.value"
                :editable="canWrite"
                :approved="state.version.value.status === 'approved'"
            />

            <SalesPlanKpiInfo v-if="activeMetric" :kpi="activeMetric" />

            <SalesPlanDiffPanel
                v-if="diff.rows.value !== null"
                :rows="diff.rows.value"
                :kpis="state.kpis.value"
                :loading="diff.loading.value"
                :failed="diff.failed.value"
                @close="diff.close"
                @retry="state.reload"
            />

            <SalesPlanParts
                :parts="parts.shown.value"
                :failed="parts.failed.value"
                :busy="state.busy.value"
                @submit="id => state.submitPart(id, rangeChanges.ticked.value)"
            />

            <SalesPlanVersions
                :versions="state.card.value.versions"
                :selected-id="state.version.value?.id ?? null"
                @select="state.selectVersion"
                @compare="diff.open"
            />
        </div>
    </div>
</template>

<style scoped>
.sales-plan-page {
    display: flex;
    flex-direction: column;
    gap: 18px;
}
.sales-plan-page__tabs {
    margin-bottom: 0;
    overflow-x: auto;
}
</style>
