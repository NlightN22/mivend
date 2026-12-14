<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatDate } from '../../i18n/format';
import TerritoryClientCell from './TerritoryClientCell.vue';

defineProps<{
    conflict: {
        counterpartyId: string;
        counterpartyName: string;
        partner?: { id: string; number: string; name: string } | null;
        otherTerritoryName: string;
        products: number;
        from: string;
        to?: string | null;
    };
}>();
const { t, n } = useI18n();
const period = (from: string, to?: string | null): string =>
    to
        ? t('territoryProduct.range.periodRange', { from: formatDate(from), to: formatDate(to) })
        : t('territoryProduct.range.periodFrom', { from: formatDate(from) });
</script>

<template>
    <i18n-t keypath="territoryProduct.range.result.conflictRow" tag="span" scope="global">
        <template #counterparty>
            <TerritoryClientCell
                inline
                :partner="conflict.partner"
                :counterparty-id="conflict.counterpartyId"
                :counterparty-name="conflict.counterpartyName"
            />
        </template>
        <template #territory>{{ conflict.otherTerritoryName }}</template>
        <template #products>{{ n(conflict.products) }}</template>
        <template #period>{{ period(conflict.from, conflict.to) }}</template>
    </i18n-t>
</template>
