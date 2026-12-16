<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import {
    approvalCauseLabelKey,
    approvalKindLabelKey,
    type OrderApprovalCause,
} from '../../api/orderApprovalCauses';

defineProps<{ causes: OrderApprovalCause[] | null; error: string }>();
const { t } = useI18n();
</script>

<template>
    <MvNotice v-if="error" variant="error" data-testid="approval-causes-error">{{
        error
    }}</MvNotice>
    <MvNotice
        v-else-if="causes && causes.length === 0"
        variant="success"
        data-testid="approval-causes-closed"
    >
        {{ t('orderDetail.approvalCauses.closed') }}
    </MvNotice>
    <MvNotice v-else-if="causes" variant="warning" data-testid="approval-causes">
        <strong>{{ t('orderDetail.approvalCauses.title') }}</strong>
        <ul class="causes__list">
            <li v-for="item in causes" :key="item.approvalType">
                {{ t(approvalKindLabelKey(item.approvalType)) }}:
                {{ item.causes.map(code => t(approvalCauseLabelKey(code))).join(', ') }}
            </li>
        </ul>
    </MvNotice>
</template>

<style scoped>
.causes__list {
    margin: 6px 0 0;
    padding-left: 18px;
}
</style>
