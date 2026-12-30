<script setup lang="ts">
import { useI18n } from 'vue-i18n';

defineProps<{ own: number | null; supplier: number | null }>();
const { t } = useI18n();
</script>

<template>
    <template v-if="own !== null">
        <dt>{{ t('rebatePages.funding.own') }}</dt>
        <dd data-testid="funding-own">{{ own }}</dd>
    </template>
    <template v-if="supplier !== null">
        <dt>{{ t('rebatePages.funding.supplier') }}</dt>
        <dd data-testid="funding-supplier">{{ supplier }}</dd>
    </template>
</template>
