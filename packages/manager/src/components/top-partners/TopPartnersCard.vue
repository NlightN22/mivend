<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { useTopPartners } from '../../composables/useTopPartners';
import TopPartnersBody from './TopPartnersBody.vue';

const { t } = useI18n();
const { card, loading, failed } = useTopPartners();
</script>

<template>
    <MvPanel :title="t('topPartners.title')" data-testid="top-partners">
        <TopPartnersBody :card="card" :loading="loading" :failed="failed" />
    </MvPanel>
</template>
