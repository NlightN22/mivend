<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import TopPartnersCard from './TopPartnersCard.vue';

const { t } = useI18n();
const analytics = usePermissionGate('ReadAnalytics');
const partners = usePermissionGate('ReadPartners');
const reason = computed(() =>
    !analytics.allowed.value
        ? analytics.reason.value
        : !partners.allowed.value
          ? partners.reason.value
          : '',
);
</script>

<template>
    <TopPartnersCard v-if="!reason" />
    <MvPanel v-else :title="t('topPartners.title')" data-testid="top-partners-blocked">
        <MvNotice variant="info">{{ reason }}</MvNotice>
    </MvPanel>
</template>
