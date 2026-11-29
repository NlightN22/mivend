<script setup lang="ts">
import { useI18n } from 'vue-i18n';

defineProps<{ url: string | null }>();
const { t } = useI18n();
</script>

<template>
    <a v-if="url" :href="url" target="_blank" rel="noopener noreferrer">{{
        t('externalApprovals.list.openInService')
    }}</a>
    <span v-else class="approval-service-link__none">—</span>
</template>

<style scoped>
.approval-service-link__none {
    color: var(--el-text-color-secondary);
}
</style>
