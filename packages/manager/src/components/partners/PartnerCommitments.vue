<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice, MvPanel, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { usePartnerCommitments } from '../../composables/usePartnerCommitments';
import { partnerCommitmentView } from '../../utils/partnerCommitmentView';
import { counterpartyCardPath } from '../../utils/counterpartyCard';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const ids = computed(() => [props.partnerId]);
const { byPartner, loading, failed, reload } = usePartnerCommitments(ids, () => true);
const summary = computed(() => byPartner.value.get(props.partnerId) ?? null);
const view = computed(() => (summary.value ? partnerCommitmentView(summary.value) : null));
const evaluated = computed(() =>
    view.value?.evaluatedAt ? formatDate(new Date(view.value.evaluatedAt)) : null,
);
const stateLabel = (key: string): string => t(`contracts.commitments.fulfilment.state.${key}`);
</script>

<template>
    <MvSkeleton v-if="loading && !summary" />
    <MvErrorState
        v-else-if="failed"
        :retry-label="t('common.retry')"
        :title="t('partners.commitments.loadFailedTitle')"
        :message="t('partners.commitments.loadFailedMessage')"
        @retry="reload"
    />
    <MvPanel v-else-if="summary && view" data-testid="partner-commitments">
        <h2 class="partner-commitments__title">{{ t('partners.commitments.title') }}</h2>
        <div class="partner-commitments__head">
            <MvStatusBadge :variant="view.variant" data-testid="partner-commitments-state">{{
                stateLabel(view.key)
            }}</MvStatusBadge>
            <span
                v-if="view.percent !== null"
                class="partner-commitments__percent"
                :title="t('partners.commitments.percentHint')"
                data-testid="partner-commitments-percent"
                >{{
                    t('contracts.commitments.fulfilment.percent', { percent: view.percent })
                }}</span
            >
            <MvStatusBadge
                v-if="view.unreachable > 0"
                variant="orange"
                :title="t('contracts.commitments.fulfilment.unreachableHint')"
                >{{ t('partners.commitments.unreachable', { n: view.unreachable }) }}</MvStatusBadge
            >
        </div>
        <ul class="partner-commitments__counts">
            <li v-for="item in view.counts" :key="item.key">
                {{ stateLabel(item.key) }}: <b>{{ item.n }}</b>
            </li>
        </ul>
        <p class="partner-commitments__meta">
            {{
                t('partners.commitments.coverage', {
                    n: summary.counterpartiesWithCommitments,
                    total: summary.counterpartiesVisible,
                })
            }}
            <template v-if="evaluated">
                · {{ t('partners.commitments.oldestEvaluation', { date: evaluated }) }}</template
            >
        </p>
        <MvNotice v-if="summary.hasLeftOut" variant="warning" data-testid="commitment-left-out">{{
            t('contracts.commitments.leftOut.short')
        }}</MvNotice>
        <MvNotice v-if="view.partial" variant="info" data-testid="partner-commitments-partial">{{
            t('partners.commitments.partial')
        }}</MvNotice>
        <RouterLink
            :to="counterpartyCardPath(summary.worstCounterpartyId, partnerId)"
            data-testid="partner-commitments-link"
            >{{ t('partners.commitments.openCounterparty') }}</RouterLink
        >
    </MvPanel>
</template>

<style scoped>
.partner-commitments__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-commitments__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.partner-commitments__percent {
    font-weight: 600;
}

.partner-commitments__counts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 12px 0;
    padding: 0;
    list-style: none;
}

.partner-commitments__meta {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
