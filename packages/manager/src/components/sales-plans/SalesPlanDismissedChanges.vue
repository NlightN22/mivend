<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { formatDateTime } from '../../i18n/format';
import { useSalesPlanChangeText } from '../../composables/useSalesPlanChangeText';
import type { SalesPlanDismissedChange } from '../../api/salesPlanChanges';

defineProps<{ changes: SalesPlanDismissedChange[] }>();

const { t } = useI18n();
const changeText = useSalesPlanChangeText();
</script>

<template>
    <MvPanel :title="t('salesPlanChanges.dismissedTitle')">
        <ul class="dismissed-changes">
            <li v-for="change in changes" :key="change.id" class="dismissed-changes__item">
                <span>{{ changeText(change) }}</span>
                <span class="dismissed-changes__meta">{{
                    t('salesPlanChanges.dismissedBy', {
                        name: change.dismissedByName || t('salesPlanChanges.unknownPerson'),
                        when: formatDateTime(change.dismissedAt),
                    })
                }}</span>
                <span class="dismissed-changes__comment">{{ change.comment }}</span>
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.dismissed-changes {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.dismissed-changes__item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    color: var(--app-text-body2);
    font-size: 14px;
    overflow-wrap: anywhere;
}
.dismissed-changes__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}
.dismissed-changes__comment {
    white-space: pre-line;
}
</style>
