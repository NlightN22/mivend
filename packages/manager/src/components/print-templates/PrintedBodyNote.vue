<script setup lang="ts">
import { MvStatusBadge } from '@mivend/ui-kit';
import { useI18n } from 'vue-i18n';

defineProps<{ source: string | null | undefined }>();
const { t } = useI18n();
</script>

<template>
    <MvStatusBadge v-if="source === 'default'" variant="warning" data-testid="default-body-note">{{
        t('printForms.fromDefaultBody')
    }}</MvStatusBadge>
</template>
