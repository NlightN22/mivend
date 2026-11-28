<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import {
    approvalStateLabelKey,
    approvalStateVariant,
    isApprovalCardVisible,
} from '../../api/externalApprovalView';

const { t } = useI18n();
defineProps<{ state: string | null; reason: string | null }>();
</script>

<template>
    <MvPanel v-if="isApprovalCardVisible(state)" :title="t('externalApprovals.order.title')">
        <p class="external-approval">
            <MvStatusBadge :variant="approvalStateVariant(state ?? '')">{{
                t(approvalStateLabelKey(state ?? ''))
            }}</MvStatusBadge>
            <span class="external-approval__hint">{{
                t(`externalApprovals.order.hint.${state}`)
            }}</span>
        </p>
        <p v-if="reason" class="external-approval__reason">
            <span class="external-approval__hint">{{ t('externalApprovals.order.reason') }}</span>
            {{ reason }}
        </p>
    </MvPanel>
</template>

<style scoped>
.external-approval,
.external-approval__reason {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
}

.external-approval__reason {
    margin-top: 8px;
}

.external-approval__hint {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}
</style>
