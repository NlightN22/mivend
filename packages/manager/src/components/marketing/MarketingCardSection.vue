<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvPanel, MvStatusBadge } from '@mivend/ui-kit';

defineProps<{ title: string; filled: boolean }>();
const { t } = useI18n();
</script>

<template>
    <MvPanel :title="title" :data-filled="filled">
        <template #header-actions>
            <MvStatusBadge :variant="filled ? 'success' : 'neutral'">{{
                t(filled ? 'marketing.card.filled' : 'marketing.card.notFilled')
            }}</MvStatusBadge>
        </template>
        <slot />
    </MvPanel>
</template>
