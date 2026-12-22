<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { partnerLineState } from '../../utils/counterpartyCard';
import CreatePartnerLink from '../partners/CreatePartnerLink.vue';

const props = defineProps<{
    counterpartyId: string;
    current: { id: string | null; name: string | null } | null | undefined;
}>();
const { t } = useI18n();
const auth = useAuthStore();
const state = computed(() => partnerLineState(props.current, auth.hasPermission('ReadPartners')));
</script>

<template>
    <p class="partner-line" data-testid="counterparty-partner-line">
        <span class="partner-line__label">{{ t('customers.detail.partner') }}:</span>
        <RouterLink v-if="state === 'visible'" :to="`/partners/${current?.id}`">{{
            current?.name ?? current?.id
        }}</RouterLink>
        <span v-else-if="state === 'hidden'" data-testid="partner-line-hidden">{{
            t('customers.detail.partnerHidden')
        }}</span>
        <template v-else>
            <span data-testid="partner-line-none">{{ t('customers.detail.noPartner') }}</span>
            <CreatePartnerLink :counterparty-id="counterpartyId" />
        </template>
    </p>
</template>

<style scoped>
.partner-line {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    font-size: 14px;
}

.partner-line__label {
    color: var(--el-text-color-secondary);
}
</style>
