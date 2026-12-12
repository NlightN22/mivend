<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { CustomerPartner } from './customersRows';

defineProps<{ partner: CustomerPartner }>();

const { t } = useI18n();
</script>

<template>
    <RouterLink
        v-if="partner.state === 'linked'"
        class="mv-cell-link"
        :title="partner.name"
        :to="`/partners/${partner.id}`"
        >{{ partner.name }}</RouterLink
    >
    <span v-else class="mv-cell-meta">{{ t(`customers.list.partner.${partner.state}`) }}</span>
</template>
