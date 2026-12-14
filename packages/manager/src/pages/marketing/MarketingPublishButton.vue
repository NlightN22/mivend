<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { publishMarketingActivity } from '../../api/marketing';
import { useAuthStore } from '../../stores/auth';

const props = defineProps<{ activityId: string; status: string; modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [published: boolean] }>();

const { t } = useI18n();
const auth = useAuthStore();
const busy = ref(false);
const failed = ref(false);
const visible = computed(
    () =>
        auth.hasPermission('RequestDiscountGrantApproval') &&
        (props.modelValue || ['active', 'expiring-soon', 'expired'].includes(props.status)),
);

async function toggle(): Promise<void> {
    busy.value = true;
    failed.value = false;
    try {
        emit(
            'update:modelValue',
            await publishMarketingActivity(props.activityId, !props.modelValue),
        );
    } catch (e) {
        console.error('[MarketingPublishButton]', e);
        failed.value = true;
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <div v-if="visible">
        <MvButton
            :variant="modelValue ? 'secondary' : 'primary'"
            :disabled="busy"
            data-testid="marketing-publish"
            @click="toggle"
            >{{ t(modelValue ? 'marketing.publish.withdraw' : 'marketing.publish.show') }}</MvButton
        >
        <MvNotice v-if="failed" variant="error">{{ t('marketing.publish.failed') }}</MvNotice>
    </div>
</template>
