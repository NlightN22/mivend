<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';

const { t } = useI18n();
</script>

<template>
    <div>
        <CommercialTermsTabs />
        <h1 class="catalog-title">
            {{ t('setupCatalogs.financial.title') }}
            <GlossaryHint term="setupFinancial" />
        </h1>
        <p class="catalog-hint">{{ t('setupCatalogs.financial.hint') }}</p>
        <MvNotice variant="info" class="catalog-note" data-testid="financial-empty">
            <strong>{{ t('setupCatalogs.financial.emptyTitle') }}</strong>
            <br />
            {{ t('setupCatalogs.financial.emptyMessage') }}
        </MvNotice>
    </div>
</template>

<style scoped>
.catalog-title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.catalog-hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
.catalog-note {
    max-width: 720px;
}
</style>
