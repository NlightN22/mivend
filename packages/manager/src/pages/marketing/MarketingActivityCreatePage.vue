<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import MarketingActivityForm from '../../components/marketing/MarketingActivityForm.vue';

const { t } = useI18n();
const router = useRouter();
const LIST = '/commercial-terms/marketing';
</script>

<template>
    <div class="marketing-create">
        <div>
            <RouterLink class="marketing-create__back" :to="LIST">{{
                t('marketing.card.back')
            }}</RouterLink>
            <h1 class="marketing-create__title">{{ t('marketing.form.title') }}</h1>
        </div>
        <MvPanel>
            <MarketingActivityForm
                @created="router.push(`${LIST}/${$event}`)"
                @cancel="router.push(LIST)"
            />
        </MvPanel>
    </div>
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

.marketing-create__title {
    margin: 6px 0 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .marketing-create__title {
        font-size: 22px;
    }
}
</style>
