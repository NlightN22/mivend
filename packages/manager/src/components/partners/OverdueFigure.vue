<script setup lang="ts">
import { IconInfoCircle } from '@tabler/icons-vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';

defineProps<{ text: string; disabled?: boolean }>();
const emit = defineEmits<{ open: [] }>();
const { t } = useI18n();
const canOpen = useAuthStore().hasPermission('ReadCounterpartyCredit');
</script>

<template>
    <button
        v-if="!disabled && canOpen"
        type="button"
        class="overdue-figure"
        data-testid="overdue-figure"
        :title="t('overdueBreakdown.open')"
        @click="emit('open')"
    >
        <span>{{ text }}</span>
        <IconInfoCircle :size="16" aria-hidden="true" />
        <span class="overdue-figure__sr">{{ t('overdueBreakdown.open') }}</span>
    </button>
    <span v-else>{{ text }}</span>
</template>

<style scoped>
.overdue-figure {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    padding: 0;
    font: inherit;
    color: var(--app-nav-accent);
    text-decoration: underline;
    cursor: pointer;
    background: none;
    border: 0;
}

.overdue-figure__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
}
</style>
