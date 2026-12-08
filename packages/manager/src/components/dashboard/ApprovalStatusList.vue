<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { SubmittedApproval } from '../../api/dashboard';
import {
    EXTERNAL_STATE_VARIANT,
    externalDocumentPath,
    externalStateLabelKey,
    externalTypeLabelKey,
} from '../../api/externalApprovalList';

defineProps<{ approvals: SubmittedApproval[] }>();
const router = useRouter();
const { t } = useI18n();
</script>

<template>
    <ul class="approval-list">
        <li v-if="!approvals.length" class="approval-list__empty">
            {{ t('dashboardParts.approvalStatus.empty') }}
        </li>
        <li
            v-for="approval in approvals"
            :key="approval.id"
            class="approval-list__item"
            @click="router.push(externalDocumentPath(approval) ?? '/approvals')"
        >
            <span class="approval-list__title"
                >{{ t(externalTypeLabelKey(approval.type)) }} {{ approval.documentNumber }}</span
            >
            <MvStatusBadge :variant="EXTERNAL_STATE_VARIANT[approval.state] ?? 'neutral'">
                {{ t(externalStateLabelKey(approval.state)) }}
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
