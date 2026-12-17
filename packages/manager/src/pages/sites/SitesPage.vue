<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { useSitesList } from '../../composables/useSitesList';
import SitesTable from '../../components/sites/SitesTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useSitesList();
</script>

<template>
    <div>
        <div class="sites-page__header">
            <div class="sites-page__breadcrumb">
                {{ t('shell.nav.clientBase') }} / {{ t('sites.page.breadcrumb') }}
            </div>
            <h1 class="sites-page__title">
                {{ t('sites.page.title') }}
                <GlossaryHint term="site" />
            </h1>
        </div>
        <SitesTable :list="list" :administrator-id="authStore.administrator?.id ?? 'anonymous'" />
    </div>
</template>

<style scoped>
.sites-page__header {
    margin-bottom: 14px;
}

.sites-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.sites-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .sites-page__breadcrumb {
        display: none;
    }

    .sites-page__title {
        font-size: 22px;
    }
}
</style>
