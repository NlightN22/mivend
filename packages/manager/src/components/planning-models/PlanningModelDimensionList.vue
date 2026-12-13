<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { dimensionLabel } from '../../utils/planningModelLabels';

defineProps<{
    dimensions: { dimension: string; name: string; required: boolean; isPeriod: boolean }[];
}>();
const { t } = useI18n();
</script>

<template>
    <ol class="model-dimensions">
        <li v-for="(d, index) in dimensions" :key="d.dimension" class="model-dimensions__row">
            <span class="model-dimensions__position">{{ index + 1 }}</span>
            <span class="model-dimensions__name">{{ dimensionLabel(d.dimension, d.name) }}</span>
            <MvStatusBadge v-if="d.isPeriod" variant="info">{{
                t('planningModels.dimensionRole.period')
            }}</MvStatusBadge>
            <MvStatusBadge v-else :variant="d.required ? 'success' : 'neutral'">{{
                t(`planningModels.dimensionRole.${d.required ? 'required' : 'optional'}`)
            }}</MvStatusBadge>
        </li>
    </ol>
</template>

<style scoped>
.model-dimensions {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.model-dimensions__row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
}
.model-dimensions__position {
    flex: none;
    width: 22px;
    color: var(--app-text-grey);
    font-size: 13px;
    text-align: right;
}
.model-dimensions__name {
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
