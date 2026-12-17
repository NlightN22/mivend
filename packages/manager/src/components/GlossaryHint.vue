<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvHelpHint } from '@mivend/ui-kit';

export type GlossaryTerm = 'partner' | 'counterparty' | 'site' | 'portalUser' | 'portalAccess';

defineProps<{ term: GlossaryTerm }>();
const { t } = useI18n();
</script>

<template>
    <MvHelpHint
        :label="t('glossary.ask', { name: t(`glossary.${term}.name`) })"
        :title="t(`glossary.${term}.name`)"
        :text="t(`glossary.${term}.short`)"
    />
</template>
