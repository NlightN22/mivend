<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { usePartnersList } from '../../composables/usePartnersList';
import PartnerTaxIdOverlaps from '../../components/partners/PartnerTaxIdOverlaps.vue';
import PartnersTable from '../../components/partners/PartnersTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = usePartnersList();
</script>

<template>
    <div>
        <div class="partners-page__header">
            <div class="partners-page__breadcrumb">{{ t('partners.page.breadcrumb') }}</div>
            <h1 class="partners-page__title">
                {{ t('partners.page.title') }}
                <GlossaryHint term="partner" />
            </h1>
        </div>
        <PartnerTaxIdOverlaps v-if="authStore.hasPermission('ManagePartnerStructure')" />
        <PartnersTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        />
    </div>
</template>

<style scoped>
.partners-page__header {
    margin-bottom: 14px;
}

.partners-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.partners-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .partners-page__breadcrumb {
        display: none;
    }

    .partners-page__title {
        font-size: 22px;
    }
}
</style>
