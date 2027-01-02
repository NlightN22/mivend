<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import type { SalesPlanCancellationForm } from '../../composables/useSalesPlanCancellation';

const props = defineProps<{
    cancellation: SalesPlanCancellationForm;
    effectiveVersionId: string | null;
    // When the effective version was approved; a later approval makes a stale result old news.
    effectiveDecidedAt: string | null;
}>();

const { t } = useI18n();

// A finished request is told only while it still says something about the plan as it is now.
const shown = computed(() => {
    const row = props.cancellation.state.value?.cancellation;
    if (!row) return null;
    if (row.status === 'stale') {
        return (props.effectiveDecidedAt ?? '') > (row.decidedAt ?? '') ? null : row;
    }
    if (row.status === 'approved') return props.effectiveVersionId === null ? row : null;
    return row.versionId === props.effectiveVersionId ? row : null;
});
const noticeKey = computed(() => {
    const row = shown.value;
    if (!row) return '';
    const auto = row.status === 'approved' && row.auto;
    return `salesPlans.cancellation.${auto ? 'approvedAuto' : row.status}`;
});

const BLOCKED_NOTICES: Record<string, string> = {
    PLAN_CANCEL_OPEN_REVISION: 'salesPlans.cancellation.openRevision',
    PLAN_CANCEL_ENDED_DIRECTOR_ONLY: 'salesPlans.cancellation.endedDirectorOnly',
};
const blockedKey = computed(
    () => BLOCKED_NOTICES[props.cancellation.state.value?.blockedReason ?? ''] ?? '',
);
</script>

<template>
    <MvNotice v-if="cancellation.loadFailed.value" variant="warning">
        {{ t('salesPlans.cancellation.loadFailed') }}
        <MvButton variant="secondary" @click="cancellation.reload">{{
            t('salesPlans.cancellation.retry')
        }}</MvButton>
    </MvNotice>
    <MvNotice v-if="shown" :variant="shown.status === 'pending' ? 'info' : 'warning'">
        <div>{{ t(noticeKey, { number: shown.number }) }}</div>
        <div v-if="shown.reason">
            {{ t('salesPlans.cancellation.reasonLabel', { text: shown.reason }) }}
        </div>
        <div v-if="shown.comment && shown.status !== 'stale'">
            {{ t('salesPlans.cancellation.commentLabel', { text: shown.comment }) }}
        </div>
    </MvNotice>
    <MvNotice v-if="blockedKey" variant="info">{{ t(blockedKey) }}</MvNotice>
</template>
