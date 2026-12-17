<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { usePartnerTerms } from '../../composables/usePartnerTerms';
import { useAuthStore } from '../../stores/auth';
import {
    SPECIAL_TERMS_NEW_ROUTE_NAME,
    partnerMarketingLink,
    partnerTermsLink,
} from '../../utils/partnerTermsLinks';
import PartnerTermsActive from './PartnerTermsActive.vue';
import PartnerTermsHistory from './PartnerTermsHistory.vue';
import PartnerTermsMarketing from './PartnerTermsMarketing.vue';

const props = defineProps<{ partnerId: string; partnerName: string }>();
const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const { data, loading, loaded, failed, reload } = usePartnerTerms(toRef(props, 'partnerId'));
const canCreate = computed(() => auth.hasPermission('RequestDiscountGrantApproval'));
const termsLink = computed(() => partnerTermsLink(props.partnerId, props.partnerName));
const marketingLink = computed(() => partnerMarketingLink(props.partnerId, props.partnerName));

function create(): void {
    void router.push({ name: SPECIAL_TERMS_NEW_ROUTE_NAME, query: { partner: props.partnerId } });
}
</script>

<template>
    <MvSkeleton v-if="loading && !loaded" />
    <MvErrorState
        v-else-if="failed"
        :retry-label="t('common.retry')"
        :title="t('partners.terms.loadFailedTitle')"
        :message="t('partners.terms.loadFailedMessage')"
        @retry="reload"
    />
    <MvPanel v-else data-testid="partner-terms">
        <div class="partner-terms__head">
            <h2 class="partner-terms__title">{{ t('partners.terms.title') }}</h2>
            <MvButton
                v-if="canCreate"
                native-type="button"
                data-testid="partner-terms-create"
                @click="create"
                >{{ t('partners.terms.create') }}</MvButton
            >
        </div>
        <div class="partner-terms__counters">
            <RouterLink :to="termsLink" data-testid="partner-terms-counter-terms"
                >{{ t('partners.terms.countTerms') }}: <b>{{ data.termsTotal }}</b></RouterLink
            >
            <RouterLink :to="marketingLink" data-testid="partner-terms-counter-marketing"
                >{{ t('partners.terms.countMarketing') }}:
                <b>{{ data.activitiesTotal }}</b></RouterLink
            >
        </div>
        <PartnerTermsActive :items="data.terms" :total="data.termsTotal" :link="termsLink" />
        <PartnerTermsMarketing
            :items="data.activities"
            :total="data.activitiesTotal"
            :link="marketingLink"
        />
        <PartnerTermsHistory :partner-id="partnerId" :partner-name="partnerName" />
    </MvPanel>
</template>

<style scoped>
.partner-terms__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 12px;
}

.partner-terms__title {
    margin: 0;
    font-size: 18px;
}

.partner-terms__counters {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
    margin-bottom: 12px;
}

@media (max-width: 639px) {
    .partner-terms__counters {
        flex-direction: column;
    }
}
</style>
