<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import SliceSetsList from '../../components/sales-kpis/SliceSetsList.vue';

const { t } = useI18n();
const canManage = computed(() => useAuthStore().hasPermission('ManageSalesPlanKpis'));
</script>

<template>
    <div v-if="!canManage" class="slice-sets-page">
        <h1>{{ t('settingsSystem.notAuthorized') }}</h1>
    </div>
    <div v-else class="slice-sets-page">
        <h1 class="slice-sets-page__title">
            {{ t('salesKpis.sets.title') }}
            <GlossaryHint term="sliceSet" />
        </h1>
        <p class="slice-sets-page__hint">{{ t('salesKpis.sets.hint') }}</p>
        <SliceSetsList />
    </div>
</template>

<style scoped>
.slice-sets-page__title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.slice-sets-page__hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
