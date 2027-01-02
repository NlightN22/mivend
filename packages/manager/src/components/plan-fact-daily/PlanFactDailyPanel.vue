<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { useAuthStore } from '../../stores/auth';
import PlanFactDailyCard from './PlanFactDailyCard.vue';

const { t } = useI18n();
const auth = useAuthStore();
const plans = usePermissionGate('ReadSalesPlans');
const analytics = usePermissionGate('ReadAnalytics');
const reason = computed(() =>
    !plans.allowed.value
        ? plans.reason.value
        : !analytics.allowed.value
          ? analytics.reason.value
          : '',
);
const administratorId = computed(() => auth.administrator?.id ?? '');
</script>

<template>
    <PlanFactDailyCard v-if="!reason && administratorId" :administrator-id="administratorId" />
    <MvPanel
        v-else-if="reason"
        :title="t('planFactDaily.title')"
        data-testid="plan-fact-daily-blocked"
    >
        <MvNotice variant="info">{{ reason }}</MvNotice>
    </MvPanel>
</template>
