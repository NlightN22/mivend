<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { notify } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { permissionReason } from '../../utils/permissionReason';
import { REGISTRY_RIGHT } from '../../utils/counterpartyRegistry';

const i18n = useI18n();
const { t } = i18n;
const authStore = useAuthStore();

interface QuickAction {
    label: string;
    description: string;
    to: string;
    reason: string;
}

const action = (name: string, to: string, ...rights: string[]): QuickAction => ({
    label: t(`dashboardParts.quick.${name}`),
    description: t(`dashboardParts.quick.${name}Hint`),
    to,
    reason:
        rights.length && !rights.some(right => authStore.hasPermission(right))
            ? permissionReason(i18n, rights)
            : '',
});

const actions = computed(() => {
    const partners = authStore.hasPermission('ReadPartners');
    return [
        ...(partners
            ? [action('findPartner', '/partners')]
            : authStore.hasPermission(REGISTRY_RIGHT)
              ? [action('findCustomer', '/customers')]
              : []),
        action(
            'newDiscount',
            '/commercial-terms/special-terms/new',
            'RequestDiscountGrantApproval',
        ),
        ...(partners
            ? [action('newPartner', '/partners/new', 'EditPartners', 'CreatePartner')]
            : []),
    ];
});
</script>

<template>
    <div class="quick-actions">
        <template v-for="action in actions" :key="action.to">
            <RouterLink v-if="!action.reason" class="quick-actions__item" :to="action.to">
                <strong>{{ action.label }}</strong>
                <span>{{ action.description }}</span>
            </RouterLink>
            <button
                v-else
                type="button"
                class="quick-actions__item quick-actions__item--blocked"
                :title="action.reason"
                @click="notify(action.reason, 'warning', { ephemeral: true })"
            >
                <strong>{{ action.label }}</strong>
                <span>{{ action.reason }}</span>
            </button>
        </template>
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
.quick-actions__item--blocked {
    font: inherit;
    text-align: left;
    cursor: not-allowed;
    opacity: 0.6;
}
</style>
