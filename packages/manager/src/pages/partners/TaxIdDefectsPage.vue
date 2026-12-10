<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { useTaxIdDefects } from '../../composables/useTaxIdDefects';
import TaxIdDefectsTable from '../../components/partners/TaxIdDefectsTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useTaxIdDefects();
</script>

<template>
    <div>
        <div class="tax-id-defects__header">
            <div class="tax-id-defects__breadcrumb">
                <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink> /
                {{ t('partners.taxIdDefects.breadcrumb') }}
            </div>
            <h1 class="tax-id-defects__title">{{ t('partners.taxIdDefects.title') }}</h1>
            <p class="tax-id-defects__hint">{{ t('partners.taxIdDefects.hint') }}</p>
        </div>
        <TaxIdDefectsTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        />
    </div>
</template>

<style scoped>
.tax-id-defects__header {
    margin-bottom: 14px;
}

.tax-id-defects__breadcrumb,
.tax-id-defects__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
}

.tax-id-defects__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.tax-id-defects__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .tax-id-defects__breadcrumb {
        display: none;
    }

    .tax-id-defects__title {
        font-size: 22px;
    }
}
</style>
