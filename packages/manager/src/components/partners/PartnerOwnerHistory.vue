<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatDate } from '../../i18n/format';
import type { PartnerOwnerCard } from '../../api/partnerOwner';

defineProps<{ history: PartnerOwnerCard['history'] }>();
const { t } = useI18n();
</script>

<template>
    <ul class="owner-history" data-testid="partner-owner-history">
        <li v-for="row in history" :key="row.id" class="owner-history__row">
            <strong>{{ row.positionName }}</strong>
            <span>
                {{ formatDate(row.validFrom) }} –
                {{ row.validTo ? formatDate(row.validTo) : t('partners.owner.open') }}
            </span>
            <span v-if="row.changedByName" class="owner-history__by">{{
                t('partners.owner.changedBy', { name: row.changedByName })
            }}</span>
        </li>
    </ul>
</template>

<style scoped>
.owner-history {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.owner-history__row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
}

.owner-history__by {
    color: var(--mv-text-secondary);
}
</style>
