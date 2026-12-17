<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import PlanningModelsTable from '../../components/planning-models/PlanningModelsTable.vue';

const { t } = useI18n();
const canRead = computed(() => useAuthStore().hasPermission('ReadSalesPlans'));
</script>

<template>
    <div v-if="!canRead" class="planning-models-page">
        <h1>{{ t('settingsSystem.notAuthorized') }}</h1>
    </div>
    <div v-else class="planning-models-page">
        <h1 class="planning-models-page__title">
            {{ t('planningModels.title') }}
            <GlossaryHint term="planningModel" />
        </h1>
        <p class="planning-models-page__hint">{{ t('planningModels.hint') }}</p>
        <PlanningModelsTable />
    </div>
</template>

<style scoped>
.planning-models-page__title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.planning-models-page__hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
