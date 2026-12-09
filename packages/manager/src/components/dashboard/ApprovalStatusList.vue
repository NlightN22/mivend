<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { SubmittedApproval } from '../../api/dashboard';
import { describeWorkTask } from '../../api/workTaskLabels';

defineProps<{ approvals: SubmittedApproval[] }>();
const { t } = useI18n();

function open(approval: SubmittedApproval): void {
    if (approval.cardUrl) window.open(approval.cardUrl, '_blank', 'noopener');
}
</script>

<template>
    <ul class="approval-list">
        <li v-if="!approvals.length" class="approval-list__empty">
            {{ t('dashboardParts.approvalStatus.empty') }}
        </li>
        <li
            v-for="approval in approvals"
            :key="approval.taskId"
            class="approval-list__item"
            :title="t('dashboardParts.approvalStatus.openCard')"
            @click="open(approval)"
        >
            <span class="approval-list__title">{{ describeWorkTask(approval, t) }}</span>
            <MvStatusBadge v-if="approval.overdue" variant="danger">
                {{ t('dashboardParts.approvalStatus.overdue') }}
            </MvStatusBadge>
        </li>
    </ul>
</template>

<style scoped>
.approval-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.approval-list__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
}

.approval-list__item:hover {
    background: var(--el-fill-color-light);
    border-color: var(--el-border-color);
}

.approval-list__title {
    color: var(--el-text-color-primary);
}

.approval-list__empty {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    padding: 10px 12px;
}
</style>
