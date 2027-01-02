<script setup lang="ts">
import GlossaryHint from '../GlossaryHint.vue';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCopyButton,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import {
    SALES_PLAN_STATUS_VARIANT,
    type SalesPlanCard,
    type SalesPlanStatus,
    type SalesPlanVersion,
} from '../../api/salesPlans';
import { useSalesPlanCancellation } from '../../composables/useSalesPlanCancellation';
import { formatPeriod } from './salesPlansRows';
import { granularityLabel, policyLabel } from '../../utils/planningModelLabels';
import SalesPlanCancelAction from './SalesPlanCancelAction.vue';
import SalesPlanCancellation from './SalesPlanCancellation.vue';
import SalesPlanOverlapNotice from './SalesPlanOverlapNotice.vue';
import type { SalesPlanOverlap } from '../../composables/salesPlanOverlap';

const props = defineProps<{
    card: SalesPlanCard;
    version: SalesPlanVersion | null;
    busy: boolean;
    actionError: boolean;
    actionErrorCode?: string | null;
    actionOverlap?: SalesPlanOverlap | null;
    // The caller's own top line when it is not the whole plan (a head or a manager).
    part?: { kind: string; name: string } | null;
    // Range changes the author has not ticked yet; the plan cannot go up meanwhile.
    submitBlocked?: boolean;
    // Parts of the latest revision already with the approvals service, and whether none is left to send.
    partsPending?: boolean;
    nothingToSubmit?: boolean;
}>();
const emit = defineEmits<{
    revise: [justification: string];
    submit: [];
    withdraw: [];
    refresh: [];
    cancelled: [];
}>();

const { t } = useI18n();
const pageUrl = (): string => window.location.href;
const authStore = useAuthStore();
const plan = computed(() => props.card.plan);
const latest = computed(() => plan.value.latestVersion);
const cancellation = useSalesPlanCancellation(
    () => plan.value.id,
    // The blocked state follows the open revision, so its status counts too.
    () => `${plan.value.effectiveVersionId}:${latest.value.id}:${latest.value.status}`,
);
const effectiveDecidedAt = computed(
    () => props.card.versions.find(v => v.id === plan.value.effectiveVersionId)?.decidedAt ?? null,
);
const status = computed(() => latest.value.status as SalesPlanStatus);

const mayEdit = computed(() => plan.value.canEdit && authStore.hasPermission('EditSalesPlans'));
const maySubmit = computed(() => plan.value.canEdit && authStore.hasPermission('SubmitSalesPlans'));
const isDraft = computed(() => status.value === 'draft');
// The version stays a draft while its parts wait; with nothing left to send it is on approval as a whole.
const allSent = computed(() => isDraft.value && props.partsPending && props.nothingToSubmit);
const canRevise = computed(() => plan.value.canRevise && authStore.hasPermission('EditSalesPlans'));
// Only changing an approved version needs a reason; the others carry the earlier one over.
const needsJustification = computed(() => status.value === 'approved');

const ACTION_ERRORS: Record<string, string> = {
    TOO_MANY_RANGE_CHANGES: 'salesPlans.rangeChanges.tooMany',
    RANGE_CHANGES_NOT_ACKNOWLEDGED: 'salesPlans.rangeChanges.notAcknowledged',
    COMPOSITION_CHANGED: 'salesPlans.composition.changed',
    COMPOSITION_LOCKED: 'salesPlans.composition.locked',
    PLAN_UNRECONCILED: 'salesAllocation.blocked.message',
    PLAN_COMPANY_NO_TOTALS: 'salesKpis.companyNoTotals',
    DISTRIBUTION_PLAN_NO_ORGANIZATION: 'salesKpis.distributionNoOrganization',
    DISTRIBUTION_PLAN_SINGLE_KPI: 'salesKpis.distributionSingleKpi',
    DISTRIBUTION_PLAN_TOTAL_TOO_LARGE: 'salesKpis.distributionTooLarge',
    PLAN_REVISE_CANCELLATION_PENDING: 'salesPlans.cancellation.reviseBlocked',
    PART_CHILDREN_NOT_APPROVED: 'salesPlans.parts.blocked.CHILDREN_NOT_APPROVED',
    PART_EMPTY: 'salesPlans.parts.blocked.EMPTY',
    PART_NO_TOTAL: 'salesPlans.parts.blocked.NO_TOTAL',
    PART_KPI_NOT_APPROVABLE: 'salesPlans.parts.blocked.KPI_NOT_APPROVABLE',
    PLAN_KPI_NOT_APPROVABLE: 'salesPlans.parts.blocked.KPI_NOT_APPROVABLE',
};
const actionErrorKey = computed(
    () => ACTION_ERRORS[props.actionErrorCode ?? ''] ?? 'salesPlans.card.actionFailed',
);

const reviseOpen = ref(false);
const justification = ref('');
const justificationMissing = computed(
    () => needsJustification.value && justification.value.trim() === '',
);
function confirmRevise(): void {
    if (justificationMissing.value) return;
    emit('revise', justification.value.trim());
    reviseOpen.value = false;
    justification.value = '';
}
</script>

<template>
    <header class="sales-plan-header">
        <div class="sales-plan-header__breadcrumb">
            <RouterLink to="/sales-plans">{{ t('salesPlans.card.breadcrumb') }}</RouterLink> /
            {{ plan.number }}
        </div>
        <div class="sales-plan-header__row">
            <h1 class="sales-plan-header__title">
                {{ plan.number }}
                <GlossaryHint term="salesPlan" />
                <MvStatusBadge v-if="!allSent" :variant="SALES_PLAN_STATUS_VARIANT[status]">{{
                    t(`salesPlans.status.${status}`)
                }}</MvStatusBadge>
                <MvStatusBadge v-if="isDraft && partsPending" variant="info">{{
                    t('salesPlans.status.submitted')
                }}</MvStatusBadge>
            </h1>
            <div class="sales-plan-header__actions">
                <MvCopyButton :value="plan.number" :label="t('salesPlans.card.copyNumber')" />
                <MvCopyButton
                    icon="share"
                    :value="pageUrl"
                    :label="t('salesPlans.card.copyLink')"
                />
                <MvButton
                    v-if="isDraft && mayEdit"
                    variant="secondary"
                    :disabled="busy || partsPending"
                    :title="partsPending ? t('salesPlans.card.withdrawBlocked') : undefined"
                    @click="emit('withdraw')"
                    >{{ t('salesPlans.card.withdraw') }}</MvButton
                >
                <MvButton
                    v-if="isDraft && mayEdit && plan.territoryId"
                    variant="secondary"
                    :disabled="busy"
                    @click="emit('refresh')"
                    >{{ t('salesPlans.composition.refresh') }}</MvButton
                >
                <SalesPlanCancelAction :cancellation="cancellation" @changed="emit('cancelled')" />
                <MvButton
                    v-if="isDraft && maySubmit && !nothingToSubmit"
                    :loading="busy"
                    :disabled="submitBlocked"
                    @click="emit('submit')"
                    >{{ t('salesPlans.card.submit') }}</MvButton
                >
                <MvButton v-if="canRevise" :disabled="busy" @click="reviseOpen = true">{{
                    t(`salesPlans.card.${status === 'cancelled' ? 'createVersion' : 'revise'}`)
                }}</MvButton>
            </div>
        </div>
        <p class="sales-plan-header__subtitle">
            <template v-if="part"
                >{{ t(`salesPlans.lines.kind.${part.kind}`) }} {{ part.name }} ·
            </template>
            {{
                plan.departmentName ??
                plan.departmentErpId ??
                t(
                    plan.modelKindCode === 'distribution'
                        ? 'salesPlans.distributionPlan'
                        : 'salesPlans.companyPlan',
                )
            }}
            ·
            {{ formatPeriod(plan.periodStart, plan.periodEnd) }} ·
            {{ t(`salesPlans.basis.${latest.basis}`) }}
            <template v-if="plan.ownerName && !part"> · {{ plan.ownerName }}</template>
            <template v-if="plan.modelName">
                ·
                {{
                    t('planningModels.header', {
                        name: plan.modelName,
                        grain: granularityLabel(plan.modelGranularity ?? ''),
                        policy: policyLabel(plan.compositionPolicy ?? ''),
                    })
                }}
            </template>
        </p>
        <div class="sales-plan-header__notices">
            <MvNotice v-for="code in plan.warnings" :key="code" variant="warning">{{
                t(`salesPlans.warning.${code}`)
            }}</MvNotice>
            <MvNotice v-if="status === 'submitted'" variant="info">{{
                t('salesPlans.card.submittedNote')
            }}</MvNotice>
            <MvNotice v-if="isDraft && partsPending" variant="info">{{
                t('salesPlans.card.partsSent')
            }}</MvNotice>
            <SalesPlanOverlapNotice v-if="actionOverlap" :overlap="actionOverlap" />
            <MvNotice v-if="actionError" variant="warning">{{ t(actionErrorKey) }}</MvNotice>
            <SalesPlanCancellation
                :cancellation="cancellation"
                :effective-version-id="plan.effectiveVersionId"
                :effective-decided-at="effectiveDecidedAt"
            />
        </div>
    </header>

    <MvModal
        v-if="reviseOpen"
        :title="t('salesPlans.card.reviseTitle')"
        @close="reviseOpen = false"
    >
        <MvFormField
            :label="t('salesPlans.card.justification')"
            :required="needsJustification"
            :error="justificationMissing ? t('salesPlans.card.justificationRequired') : undefined"
        >
            <MvInput v-model="justification" :error="justificationMissing" />
        </MvFormField>
        <div class="sales-plan-header__modal-actions">
            <MvButton variant="secondary" @click="reviseOpen = false">{{
                t('common.cancel')
            }}</MvButton>
            <MvButton :disabled="justificationMissing" @click="confirmRevise">{{
                t('salesPlans.card.reviseConfirm')
            }}</MvButton>
        </div>
    </MvModal>
</template>

<style scoped>
.sales-plan-header__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.sales-plan-header__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.sales-plan-header__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
}

.sales-plan-header__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
}

.sales-plan-header__actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}

.sales-plan-header__subtitle {
    margin: 8px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
}

.sales-plan-header__notices {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 14px;
}

.sales-plan-header__notices:empty {
    display: none;
}

.sales-plan-header__modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
}

@media (max-width: 800px) {
    .sales-plan-header__title {
        font-size: 22px;
    }
}
</style>
