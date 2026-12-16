<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvStatusBadge } from '@mivend/ui-kit';
import type { PartnerCounterpartyItem } from '../../api/partners';
import { counterpartyCardPath } from '../../utils/counterpartyCard';

defineProps<{
    partnerId: string;
    item: PartnerCounterpartyItem;
    users: number | null | undefined;
    canEdit: boolean;
}>();
defineEmits<{ remove: [id: string] }>();
const { t } = useI18n();
</script>

<template>
    <li class="cp-row" data-testid="counterparty-row">
        <RouterLink
            :to="counterpartyCardPath(item.counterpartyId, partnerId)"
            class="cp-row__name"
            >{{ item.name }}</RouterLink
        >
        <span class="cp-row__cell" :data-label="t('partners.view.structure.columns.taxId')"
            >{{ item.inn || '—' }} / {{ item.kpp || '—' }}</span
        >
        <span class="cp-row__cell cp-row__cell--pending">—</span>
        <span
            class="cp-row__cell"
            :data-label="t('partners.view.structure.columns.users')"
            data-testid="counterparty-users"
            >{{ users ?? '—' }}</span
        >
        <span
            class="cp-row__cell"
            :data-label="t('partners.view.structure.columns.contracts')"
            data-testid="counterparty-contracts"
            >{{ item.contractCount }}</span
        >
        <MvStatusBadge :variant="item.isActive ? 'success' : 'neutral'">{{
            t(
                item.isActive
                    ? 'partners.view.structure.status.active'
                    : 'partners.view.structure.status.closed',
            )
        }}</MvStatusBadge>
        <MvButton
            v-if="canEdit"
            variant="secondary"
            native-type="button"
            @click="$emit('remove', item.counterpartyId)"
            >{{ t('partners.counterparties.remove') }}</MvButton
        >
    </li>
</template>

<style scoped>
.cp-row {
    display: grid;
    grid-template-columns: var(--cp-columns);
    align-items: center;
    gap: 8px 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--app-border);
}

.cp-row__name {
    font-weight: 600;
    color: var(--el-color-primary);
    text-decoration: none;
    overflow-wrap: anywhere;
}

.cp-row__cell {
    color: var(--app-text-grey);
    font-size: 13px;
}

@media (max-width: 800px) {
    .cp-row__cell--pending {
        display: none;
    }

    .cp-row__cell[data-label]::before {
        content: attr(data-label) ': ';
        font-weight: 600;
    }
}
</style>
