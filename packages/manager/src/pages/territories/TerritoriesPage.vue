<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { useTerritoriesList } from '../../composables/useTerritoriesList';
import NoChannelsNotice from '../../components/territories/NoChannelsNotice.vue';
import { useHasActiveChannel } from '../../composables/useHasActiveChannel';
import TerritoriesTable from '../../components/territories/TerritoriesTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useTerritoriesList();
const hasChannel = useHasActiveChannel();
</script>

<template>
    <div class="territories-page">
        <div class="territories-page__header">
            <div class="territories-page__breadcrumb">{{ t('territories.page.breadcrumb') }}</div>
            <h1 class="territories-page__title">
                {{ t('territories.page.title') }}
                <GlossaryHint term="territory" />
            </h1>
        </div>
        <NoChannelsNotice v-if="hasChannel === false" />
        <TerritoriesTable
            :list="list"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        />
    </div>
</template>

<style scoped>
.territories-page__header {
    margin-bottom: 14px;
}

.territories-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.territories-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .territories-page__breadcrumb {
        display: none;
    }

    .territories-page__title {
        font-size: 22px;
    }
}
</style>
