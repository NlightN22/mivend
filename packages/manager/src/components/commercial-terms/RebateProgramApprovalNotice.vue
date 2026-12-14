<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { RebateProgramApproval } from '../../api/rebateProgram';
import { approvalNotice } from '../../utils/rebateProgramView';

const props = defineProps<{ status: string; approval?: RebateProgramApproval | null }>();
const { t } = useI18n();
const notice = computed(() => approvalNotice(props.status, props.approval ?? null));
</script>

<template>
    <MvNotice v-if="notice" :variant="notice.variant" data-testid="program-approval-note">
        {{ t(`commercialTerms.programs.approval.${notice.key}`) }}
        <span v-if="notice.comment" data-testid="program-approval-comment">
            {{ t('commercialTerms.programs.approval.comment', { comment: notice.comment }) }}
        </span>
        <small v-if="notice.detail" class="approval-detail">{{ notice.detail }}</small>
    </MvNotice>
</template>

<style scoped>
.approval-detail {
    display: block;
    margin-top: 4px;
    overflow-wrap: anywhere;
}
</style>
