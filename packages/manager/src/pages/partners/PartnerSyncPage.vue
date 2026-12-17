<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import PartnerSyncPanel from '../../components/partners/PartnerSyncPanel.vue';

const { t } = useI18n();
</script>

<template>
    <div>
        <div class="partner-sync-page__header">
            <div class="partner-sync-page__breadcrumb">
                {{ t('settingsSystem.breadcrumb') }} / {{ t('partnerSync.breadcrumb') }}
            </div>
            <h1 class="partner-sync-page__title">
                {{ t('partnerSync.title') }}
                <GlossaryHint term="partnerSync" />
            </h1>
            <p class="partner-sync-page__hint">{{ t('partnerSync.hint') }}</p>
        </div>
        <PartnerSyncPanel />
    </div>
</template>

<style scoped>
.partner-sync-page__header {
    margin-bottom: 14px;
}

.partner-sync-page__breadcrumb,
.partner-sync-page__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
    max-width: 720px;
}

.partner-sync-page__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.partner-sync-page__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .partner-sync-page__breadcrumb {
        display: none;
    }

    .partner-sync-page__title {
        font-size: 22px;
    }
}
</style>
