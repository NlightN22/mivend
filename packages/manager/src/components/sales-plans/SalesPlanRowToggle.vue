<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-vue';

defineProps<{ expanded: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
const { t } = useI18n();
</script>

<template>
    <button
        type="button"
        class="sales-plan-toggle"
        :aria-expanded="expanded"
        :aria-label="t('salesPlans.lines.toggle')"
        @click="emit('toggle')"
    >
        <IconChevronDown v-if="expanded" :size="16" />
        <IconChevronRight v-else :size="16" />
    </button>
</template>

<style scoped>
.sales-plan-toggle {
    flex: none;
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--app-nav-border-strong);
    border-radius: 6px;
    background: var(--app-surface);
    color: var(--app-text-body2);
    cursor: pointer;
}
</style>
