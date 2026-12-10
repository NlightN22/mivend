<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { useSiteDefects } from '../../composables/useSiteDefects';
import SiteDefectsTable from '../../components/partners/SiteDefectsTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useSiteDefects();
</script>

<template>
    <div>
        <div class="site-defects__header">
            <div class="site-defects__breadcrumb">
                <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink> /
                {{ t('partners.sites.defects.breadcrumb') }}
            </div>
            <h1 class="site-defects__title">{{ t('partners.sites.defects.title') }}</h1>
            <p class="site-defects__hint">{{ t('partners.sites.defects.hint') }}</p>
        </div>
        <SiteDefectsTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        />
    </div>
</template>

<style scoped>
.site-defects__header {
    margin-bottom: 14px;
}

.site-defects__breadcrumb,
.site-defects__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
}

.site-defects__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.site-defects__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .site-defects__breadcrumb {
        display: none;
    }

    .site-defects__title {
        font-size: 22px;
    }
}
</style>
