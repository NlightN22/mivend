<script setup lang="ts">
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { useI18n } from 'vue-i18n';
import { useActAsCustomer } from '../../composables/useActAsCustomer';

const { t } = useI18n();
const props = defineProps<{ counterpartyId: string }>();
const { allowed, starting, error, start } = useActAsCustomer(() => props.counterpartyId);
</script>

<template>
    <div v-if="allowed" class="act-as-customer">
        <MvButton :disabled="starting" @click="start">
            {{ t(starting ? 'orderDetail.actAsOpening' : 'orderDetail.actAsCustomer') }}
        </MvButton>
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
