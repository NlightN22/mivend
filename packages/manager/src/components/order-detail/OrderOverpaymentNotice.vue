<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { ProblemTone } from '../../utils/problemTone';

const { t } = useI18n();
const props = defineProps<{ amount: string; tone: ProblemTone }>();
const variant = computed(() => (props.tone === 'danger' ? 'error' : 'warning'));
</script>

<template>
    <MvNotice :variant="variant" data-testid="order-overpayment">
        <strong>{{ t('orderDetail.overpaid.title', { amount }) }}</strong>
        {{ t('orderDetail.overpaid.text') }}
    </MvNotice>
</template>
