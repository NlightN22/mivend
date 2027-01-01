<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { useOrderFrequency } from '../../composables/useOrderFrequency';
import OrderFrequencyBody from '../order-frequency/OrderFrequencyBody.vue';

const { t } = useI18n();
const { card, loading, failed } = useOrderFrequency();
</script>

<template>
    <MvPanel :title="t('orderFrequency.title')" data-testid="order-frequency">
        <OrderFrequencyBody :card="card" :loading="loading" :failed="failed" />
    </MvPanel>
</template>
