<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import type { CommitmentView } from '../../api/contractCommitments';
import { fulfilmentView } from '../../utils/commitmentFulfilment';

const props = defineProps<{ commitment: CommitmentView; canDecide?: boolean }>();
const { t } = useI18n();

const view = computed(() => fulfilmentView(props.commitment.fulfilment));
const decision = computed(() => props.commitment.fulfilment?.decisionResolution ?? null);
const evaluated = computed(() =>
    view.value.evaluatedAt ? formatDate(new Date(view.value.evaluatedAt)) : null,
);
</script>

<template>
    <div class="fulfilment" data-testid="fulfilment">
        <MvStatusBadge :variant="view.variant" data-testid="fulfilment-state">{{
            t(`contracts.commitments.fulfilment.state.${view.key}`)
        }}</MvStatusBadge>
        <MvStatusBadge
            v-if="view.unreachable"
            variant="orange"
            :title="t('contracts.commitments.fulfilment.unreachableHint')"
            data-testid="fulfilment-unreachable"
            >{{ t('contracts.commitments.fulfilment.unreachable') }}</MvStatusBadge
        >
        <MvStatusBadge v-if="decision" variant="info" data-testid="fulfilment-decided">{{
            t('commitmentDecision.decided', {
                resolution: t(`commitmentDecision.form.resolutions.${decision}`),
            })
        }}</MvStatusBadge>
        <RouterLink
            v-else-if="canDecide && view.unreachable"
            class="fulfilment__decide"
            :to="`/contracts/${commitment.contractId}/commitments/${commitment.id}/decision`"
            data-testid="fulfilment-decide"
            >{{ t('commitmentDecision.open') }}</RouterLink
        >
        <span
            v-if="view.percent !== null"
            class="fulfilment__percent"
            :title="t('contracts.commitments.fulfilment.percentHint')"
            data-testid="fulfilment-percent"
            >{{ t('contracts.commitments.fulfilment.percent', { percent: view.percent }) }}</span
        >
        <span
            v-if="view.forecastPercent !== null"
            class="fulfilment__percent"
            :title="t('contracts.commitments.fulfilment.forecastHint')"
            data-testid="fulfilment-forecast"
            >{{
                t('contracts.commitments.fulfilment.forecast', { percent: view.forecastPercent })
            }}</span
        >
        <span v-if="evaluated" class="fulfilment__date">{{
            t('contracts.commitments.fulfilment.evaluated', { date: evaluated })
        }}</span>
    </div>
</template>

<style scoped>
.fulfilment {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.fulfilment__decide {
    font-weight: 600;
}

.fulfilment__percent {
    font-weight: 600;
}

.fulfilment__percent + .fulfilment__percent::before {
    content: '·';
    margin-right: 8px;
    font-weight: 400;
    color: var(--el-text-color-secondary);
}

.fulfilment__date {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}
</style>
