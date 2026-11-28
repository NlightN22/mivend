<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import {
    approvalStateLabelKey,
    approvalHintKey,
    approvalReasonView,
    approvalStateVariant,
    isApprovalCardVisible,
} from '../../api/externalApprovalView';

const { t } = useI18n();
const props = defineProps<{
    state: string | null;
    reason: string | null;
    detail: string | null;
}>();
const reasonView = computed(() => (props.reason ? approvalReasonView(props.reason) : null));
</script>

<template>
    <MvPanel v-if="isApprovalCardVisible(state)" :title="t('externalApprovals.order.title')">
        <p class="external-approval">
            <MvStatusBadge :variant="approvalStateVariant(state ?? '')">{{
                t(approvalStateLabelKey(state ?? ''))
            }}</MvStatusBadge>
            <span class="external-approval__hint">{{
                t(approvalHintKey(state ?? '', reason))
            }}</span>
        </p>
        <p v-if="reasonView" class="external-approval__reason">
            <span class="external-approval__hint">{{ t('externalApprovals.order.reason') }}</span>
            {{ reasonView.key ? t(reasonView.key) : reasonView.text }}
            <span v-if="detail" class="external-approval__hint">{{ detail }}</span>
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
