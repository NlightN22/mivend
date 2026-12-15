<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { PartnerRef } from '../../api/counterpartyParties';
import type { MarketingActivityDetail } from '../../api/marketing';
import PartnerNameLink from '../partners/PartnerNameLink.vue';
import MarketingCardSection from './MarketingCardSection.vue';

defineProps<{
    activity: MarketingActivityDetail;
    audience: Array<{ id: string; name: string; partner: PartnerRef | null }>;
    // Without it the chosen customers are only counted.
    namesClients: boolean;
    filled: boolean;
}>();
const { t } = useI18n();
</script>

<template>
    <MarketingCardSection
        :title="t('marketing.card.participants')"
        :filled="filled"
        data-section="participants"
    >
        <p v-if="activity.scope === 'all'" class="participants__note">
            {{ t('marketing.scope.all') }}
        </p>
        <p v-else-if="!namesClients" class="participants__note">
            {{ t('marketing.card.customerCount', { n: activity.counterpartyIds?.length ?? 0 }) }}
        </p>
        <ul v-else class="participants__list">
            <li v-for="customer in audience" :key="customer.id">
                <PartnerNameLink :name="customer.name" :partner="customer.partner" />
            </li>
        </ul>
    </MarketingCardSection>
</template>

<style scoped>
.participants__note {
    margin: 0 0 8px;
}

.participants__list {
    margin: 0;
    padding-left: 18px;
}
</style>
