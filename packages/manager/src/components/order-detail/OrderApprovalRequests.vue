<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import {
    EXTERNAL_STATE_VARIANT,
    externalStateLabelKey,
    type ExternalApprovalItem,
} from '../../api/externalApprovalList';
import { creditTriggerLabelKeys } from '../../api/externalApprovalView';
import { requestKindKey } from '../../utils/approvalRequestKind';
import ApprovalServiceLink from '../approvals/ApprovalServiceLink.vue';

defineProps<{ items: ExternalApprovalItem[] }>();
const { t } = useI18n();
</script>

<template>
    <ul v-if="items.length" class="approval-requests">
        <li
            v-for="item in items"
            :key="item.id"
            class="approval-requests__row"
            data-testid="order-approval-request"
        >
            <MvStatusBadge :variant="EXTERNAL_STATE_VARIANT[item.state] ?? 'neutral'">{{
                t(externalStateLabelKey(item.state))
            }}</MvStatusBadge>
            <span>
                {{ t(requestKindKey(item)) }}
                <span v-if="item.requestNumber" class="approval-requests__muted">
                    № {{ item.requestNumber }}
                </span>
                <span
                    v-for="key in creditTriggerLabelKeys(item.creditTriggers)"
                    :key="key"
                    class="approval-requests__muted"
                >
                    · {{ t(key) }}
                </span>
            </span>
            <ApprovalServiceLink v-if="item.approvalUrl" :url="item.approvalUrl" />
        </li>
    </ul>
</template>

<style scoped>
.approval-requests {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
    font-size: 14px;
}

.approval-requests__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    overflow-wrap: anywhere;
}

.approval-requests__muted {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}
</style>
