<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { formatDecimal } from './contractFormat';

const props = defineProps<{
    leftOut?: {
        lines: number;
        unknownDocuments: number;
        amounts: ReadonlyArray<{ currency: string; amount: string }>;
    } | null;
}>();
const { t } = useI18n();

const unweighed = computed(() => {
    if (!props.leftOut?.lines) return null;
    const sums = props.leftOut.amounts.map(a => formatDecimal(a.amount, a.currency)).join(', ');
    return sums
        ? t('contracts.commitments.leftOut.amount', { amount: sums })
        : t('contracts.commitments.leftOut.noAmount');
});
</script>

<template>
    <MvNotice v-if="leftOut" variant="warning" data-testid="commitment-left-out">
        <div v-if="unweighed">{{ unweighed }}</div>
        <div v-if="leftOut.unknownDocuments">
            {{ t('contracts.commitments.leftOut.documents', { n: leftOut.unknownDocuments }) }}
        </div>
    </MvNotice>
</template>
