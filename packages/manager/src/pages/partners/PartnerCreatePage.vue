<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import PartnerForm from '../../components/partners/PartnerForm.vue';

const { t } = useI18n();
const router = useRouter();
</script>

<template>
    <div>
        <div class="partner-page__breadcrumb">
            <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink> /
            {{ t('partners.create.title') }}
        </div>
        <h1 class="partner-page__title">{{ t('partners.create.title') }}</h1>
        <PartnerForm
            :partner="null"
            can-edit
            @saved="router.push(`/partners/${$event}`)"
            @cancel="router.push('/partners')"
        />
    </div>
</template>

<style scoped>
.partner-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.partner-page__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.partner-page__title {
    margin: 0 0 14px;
    font-size: 28px;
    letter-spacing: -0.03em;
}
</style>
