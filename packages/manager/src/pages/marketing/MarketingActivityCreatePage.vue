<script setup lang="ts">
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import MarketingActivityForm from '../../components/marketing/MarketingActivityForm.vue';

const { t } = useI18n();
const router = useRouter();
const { partner } = useRoute().query;
const partnerId = typeof partner === 'string' ? partner : undefined;
const LIST = '/commercial-terms/marketing';
</script>

<template>
    <CommercialTermsShell term="marketingActivity" :title="t('marketing.form.title')">
        <div class="marketing-create">
            <div>
                <RouterLink class="marketing-create__back" :to="LIST">{{
                    t('marketing.card.back')
                }}</RouterLink>
            </div>
            <MvPanel>
                <MarketingActivityForm
                    :partner-id="partnerId"
                    @created="router.push(`${LIST}/${$event}`)"
                    @cancel="router.push(LIST)"
                />
            </MvPanel>
        </div>
    </CommercialTermsShell>
</template>

<style scoped>
.marketing-create {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 960px;
}

.marketing-create__back {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
