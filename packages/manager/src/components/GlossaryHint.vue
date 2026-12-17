<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvHelpHint } from '@mivend/ui-kit';
import type { GlossaryTerm } from '../utils/glossaryTerms';

defineProps<{ term: GlossaryTerm }>();
const { t, te } = useI18n();
</script>

<template>
    <MvHelpHint
        :label="t('glossary.ask', { name: t(`glossary.${term}.name`) })"
        :title="t(`glossary.${term}.name`)"
        :text="t(`glossary.${term}.short`)"
    >
        <p v-if="te(`glossary.${term}.purpose`)" class="glossary-hint__line">
            {{ t(`glossary.${term}.purpose`) }}
        </p>
        <p v-if="te(`glossary.${term}.how`)" class="glossary-hint__line">
            {{ t(`glossary.${term}.how`) }}
        </p>
    </MvHelpHint>
</template>

<style scoped>
.glossary-hint__line {
    margin: 6px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
