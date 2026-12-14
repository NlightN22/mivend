<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { PartnerRef } from '../../api/counterpartyParties';

// A name that leads to the partner; plain text when the caller may not read that partner.
defineProps<{ name: string; partner?: PartnerRef | null }>();
const { t } = useI18n();
</script>

<template>
    <RouterLink
        v-if="partner"
        class="mv-cell-link"
        data-testid="partner-link"
        :to="`/partners/${partner.id}`"
        :title="t('partnerLink.title', { name: partner.name })"
        >{{ name }}</RouterLink
    >
    <span v-else>{{ name }}</span>
</template>
