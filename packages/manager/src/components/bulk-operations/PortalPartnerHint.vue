<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';

// Shown when a portal-access grant skipped counterparties for having no current partner.
const { t } = useI18n();
const auth = useAuthStore();
</script>

<template>
    <MvNotice variant="warning">
        {{ t('bulkOperations.activation.noPartner.text') }}
        <RouterLink v-if="auth.hasPermission('EditPartners')" :to="{ name: 'partner-create' }">{{
            t('bulkOperations.activation.noPartner.create')
        }}</RouterLink>
        <template v-if="auth.hasPermission('EditPartners') && auth.hasPermission('ReadPartners')">
            ·
        </template>
        <RouterLink v-if="auth.hasPermission('ReadPartners')" :to="{ name: 'partners' }">{{
            t('bulkOperations.activation.noPartner.open')
        }}</RouterLink>
    </MvNotice>
</template>
