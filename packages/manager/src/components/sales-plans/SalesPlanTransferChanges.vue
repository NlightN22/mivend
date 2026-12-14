<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { useSalesPlanChangeText } from '../../composables/useSalesPlanChangeText';
import type { SalesPlanTransferChange } from '../../api/salesPlanChanges';
import SalesPlanRangeDismiss from './SalesPlanRangeDismiss.vue';

defineProps<{
    changes: SalesPlanTransferChange[];
    planId: string;
    policy: string | null;
}>();
const emit = defineEmits<{ dismissed: [] }>();

const { t } = useI18n();
const changeText = useSalesPlanChangeText();
</script>

<template>
    <MvPanel :title="t('salesPlanChanges.transfersTitle')">
        <MvNotice variant="warning">{{ t('salesPlanChanges.transfersIntro') }}</MvNotice>
        <MvNotice v-if="policy" variant="info">{{
            t(`salesPlanChanges.policyNote.${policy}`)
        }}</MvNotice>
        <ul class="plan-changes">
            <li v-for="change in changes" :key="change.id" class="plan-changes__item">
                <span class="plan-changes__text">{{ changeText(change) }}</span>
                <SalesPlanRangeDismiss
                    v-if="change.canDismiss"
                    :plan-id="planId"
                    :change-id="change.id"
                    :text="changeText(change)"
                    @dismissed="emit('dismissed')"
                />
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.plan-changes {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.plan-changes__item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    color: var(--app-text-body2);
    font-size: 14px;
}
.plan-changes__text {
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
