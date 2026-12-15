<script setup lang="ts">
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { useI18n } from 'vue-i18n';
import { useActAsCustomer } from '../../composables/useActAsCustomer';
import { useOrderReadiness } from '../../composables/useOrderReadiness';
import OrderReadinessList from './OrderReadinessList.vue';

const { t } = useI18n();
const props = defineProps<{ counterpartyId: string }>();
const { allowed, starting, error, start } = useActAsCustomer(() => props.counterpartyId);
const readiness = useOrderReadiness(() => (allowed.value ? props.counterpartyId : null));
</script>

<template>
    <div v-if="allowed" class="act-as-customer">
        <MvButton :disabled="starting || readiness.blocked.value" @click="start">
            {{ t(starting ? 'orderDetail.actAsOpening' : 'orderDetail.actAsCustomer') }}
        </MvButton>
        <OrderReadinessList :readiness="readiness" />
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
    </div>
</template>

<style scoped>
.act-as-customer {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
}
</style>
