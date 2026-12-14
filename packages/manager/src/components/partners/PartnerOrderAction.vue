<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';
import type { PartnerRef } from '../../composables/usePartnerStructureDialog';
import { useAuthStore } from '../../stores/auth';
import PartnerOrderDialog from './PartnerOrderDialog.vue';

defineProps<{ partner?: PartnerRef }>();
const { t } = useI18n();
const auth = useAuthStore();
// The partner step needs ReadPartners, the acting session itself needs CreateOrder.
const allowed = computed(
    () => auth.hasPermission('CreateOrder') && auth.hasPermission('ReadPartners'),
);
const open = ref(false);
</script>

<template>
    <div v-if="allowed">
        <MvButton native-type="button" data-testid="partner-order" @click="open = true">
            {{ t('partnerOrder.action') }}
        </MvButton>
        <PartnerOrderDialog v-if="open" :partner="partner ?? null" @close="open = false" />
    </div>
</template>
