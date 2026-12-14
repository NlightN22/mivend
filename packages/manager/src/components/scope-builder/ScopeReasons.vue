<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { ScopeEvaluation } from '../../api/scopeBuilder';

defineProps<{ criteria: ScopeEvaluation['criteria'] }>();
const { t, te } = useI18n();

const sliceName = (key: string): string => {
    const id = key === 'all' ? 'scopeBuilder.everything' : `settingsCommercial.slice.${key}`;
    return te(id) ? t(id) : key;
};
const reason = (code: string): string =>
    te(`scopeBuilder.reason.${code}`) ? t(`scopeBuilder.reason.${code}`) : code;
const tone = (result: string): 'success' | 'warning' | 'neutral' =>
    result === 'matched' ? 'success' : result === 'unknown' ? 'warning' : 'neutral';
</script>

<template>
    <ul class="scope-reasons">
        <li v-for="(c, index) in criteria" :key="index" class="scope-reasons__item">
            <span class="scope-reasons__name">
                {{ sliceName(c.sliceKey) }}
                <template v-if="c.exclude"> ({{ t('scopeBuilder.exclusionMark') }})</template>
            </span>
            <MvStatusBadge :variant="tone(c.result)">{{ reason(c.reason) }}</MvStatusBadge>
        </li>
    </ul>
</template>

<style scoped>
.scope-reasons {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
}

.scope-reasons__item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}
</style>
