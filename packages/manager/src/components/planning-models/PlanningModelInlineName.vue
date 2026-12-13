<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvInlineEditField } from '@mivend/ui-kit';
import type { PlanningModelCard } from '../../composables/usePlanningModelCard';

const props = defineProps<{ card: PlanningModelCard; canEdit: boolean }>();
const { t } = useI18n();

async function save(name: string): Promise<void> {
    if (!(await props.card.rename(name))) throw new Error('rename failed');
}
</script>

<template>
    <MvInlineEditField
        :model-value="card.model.value?.name ?? ''"
        :can-edit="canEdit"
        :save="save"
        :error-text="t('planningModels.card.renameFailed')"
    >
        <h1 class="planning-model-name">{{ card.model.value?.name }}</h1>
    </MvInlineEditField>
</template>

<style scoped>
.planning-model-name {
    margin: 0;
    font-size: 24px;
    letter-spacing: -0.03em;
}
</style>
