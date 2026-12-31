<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { useLineAmounts } from '../../composables/useLineAmounts';
import { PINNED_ERROR_CODE } from '../../utils/pinnedLine';

const props = defineProps<{
    saveFailed: boolean;
    errorCode: string | null;
    kpisFailed: boolean;
    pinnedAmount: number | null;
    count: boolean;
    weight: boolean;
}>();
const { t } = useI18n();
const amounts = useLineAmounts(
    () => props.count,
    () => props.weight,
);
const pinned = computed(() => props.errorCode === PINNED_ERROR_CODE);
</script>

<template>
    <MvNotice v-if="saveFailed && pinned" variant="warning">{{
        t('salesPlansChain.pinned.error', {
            amount: pinnedAmount === null ? '' : amounts.show(pinnedAmount),
        })
    }}</MvNotice>
    <MvNotice v-else-if="saveFailed" variant="warning">{{
        t('salesPlans.lines.saveFailed')
    }}</MvNotice>
    <MvNotice v-if="kpisFailed" variant="warning">{{ t('salesPlans.lines.kpisFailed') }}</MvNotice>
</template>
