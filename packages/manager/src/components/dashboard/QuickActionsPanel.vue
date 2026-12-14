<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { REGISTRY_RIGHT } from '../../utils/counterpartyRegistry';

const { t } = useI18n();
const authStore = useAuthStore();

const action = (name: string, to: string): { label: string; description: string; to: string } => ({
    label: t(`dashboardParts.quick.${name}`),
    description: t(`dashboardParts.quick.${name}Hint`),
    to,
});

const actions = computed(() => {
    const partners = authStore.hasPermission('ReadPartners');
    return [
        ...(partners
            ? [action('findPartner', '/partners')]
            : authStore.hasPermission(REGISTRY_RIGHT)
              ? [action('findCustomer', '/customers')]
              : []),
        action('newDiscount', '/discounts?source=requests'),
        ...(partners && authStore.hasPermission('EditPartners')
            ? [action('newPartner', '/partners/new')]
            : []),
    ];
});
</script>

<template>
    <div class="quick-actions">
        <RouterLink
            v-for="action in actions"
            :key="action.to"
            class="quick-actions__item"
            :to="action.to"
        >
            <strong>{{ action.label }}</strong>
            <span>{{ action.description }}</span>
        </RouterLink>
    </div>
</template>

<style scoped>
.quick-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
}

.quick-actions__item {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-height: 76px;
    padding: 12px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 14px);
    background: var(--app-surface);
    color: inherit;
    text-decoration: none;
    transition:
        border-color 0.16s ease,
        transform 0.16s ease;
}

.quick-actions__item:hover {
    border-color: var(--el-color-primary);
    transform: translateY(-1px);
}

.quick-actions__item strong {
    font-size: 13px;
    color: var(--el-text-color-primary);
}

.quick-actions__item span {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    line-height: 1.35;
}
</style>
