<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { Coverage } from '../../../utils/partnerCommitmentDraft';
import { formatCommitmentValue } from '../../contracts/contractFormat';

const props = defineProps<{
    coverage: Coverage;
    kind: string;
    currency: string | null;
}>();
const { t } = useI18n();
const money = (value: number): string =>
    formatCommitmentValue(String(value), props.kind, props.currency);
const variant = computed(() =>
    props.coverage.undistributed > 0
        ? 'danger'
        : props.coverage.surplus > 0
          ? 'warning'
          : 'success',
);
const text = computed(() => {
    const { undistributed, surplus } = props.coverage;
    if (undistributed > 0)
        return t('partnerCommitmentTree.coverage.left', { amount: money(undistributed) });
    return surplus > 0
        ? t('partnerCommitmentTree.coverage.over', { amount: money(surplus) })
        : t('partnerCommitmentTree.coverage.full');
});
</script>

<template>
    <div class="coverage-line" data-testid="partner-commitment-coverage">
        <span>{{
            t('partnerCommitmentTree.coverage.distributed', {
                amount: money(coverage.distributed),
            })
        }}</span>
        <MvStatusBadge :variant="variant">{{ text }}</MvStatusBadge>
    </div>
</template>

<style scoped>
.coverage-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
}
</style>
