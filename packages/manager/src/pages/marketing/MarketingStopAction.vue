<script setup lang="ts">
import { computed } from 'vue';
import { stopMarketingActivity, type MarketingActivityDetail } from '../../api/marketing';
import StopGrantAction from '../../components/commercial-terms/StopGrantAction.vue';
import { useAuthStore } from '../../stores/auth';

const props = defineProps<{ activity: MarketingActivityDetail }>();
const emit = defineEmits<{ stopped: [patch: Partial<MarketingActivityDetail>] }>();

const auth = useAuthStore();
const allowed = computed(
    () =>
        auth.hasPermission('RequestDiscountGrantApproval') &&
        ['active', 'expiring-soon'].includes(props.activity.status),
);

async function stop(reason: string): Promise<void> {
    emit('stopped', await stopMarketingActivity(props.activity.id, reason));
}
</script>

<template>
    <StopGrantAction
        :stopped-at="activity.stoppedAt"
        :stopped-by-name="activity.stoppedByName"
        :stop-reason="activity.stopReason"
        :allowed="allowed"
        :stop="stop"
    />
</template>
