<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import TerritoryCreateForm from '../../components/territories/TerritoryCreateForm.vue';

const { t } = useI18n();
</script>

<template>
    <div class="territory-create-page">
        <div class="territory-create-page__breadcrumb">
            <RouterLink to="/territories">{{ t('territories.page.breadcrumb') }}</RouterLink> /
            {{ t('territories.create.title') }}
        </div>
        <h1 class="territory-create-page__title">
            {{ t('territories.create.title') }}
            <GlossaryHint term="territory" />
        </h1>
        <TerritoryCreateForm />
    </div>
</template>

<style scoped>
.territory-create-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.territory-create-page__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.territory-create-page__title {
    margin: 0 0 14px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .territory-create-page__title {
        font-size: 22px;
    }
}
</style>
