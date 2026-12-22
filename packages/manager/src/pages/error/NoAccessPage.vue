<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { permissionReason } from '../../utils/permissionReason';

const i18n = useI18n();
const { t } = i18n;
const route = useRoute();
const list = (key: string): string[] =>
    String(route.query[key] ?? '')
        .split(',')
        .filter(Boolean);
const reasons = computed(() =>
    [
        list('any').length ? permissionReason(i18n, list('any'), 'any') : '',
        list('all').length ? permissionReason(i18n, list('all'), 'all') : '',
    ].filter(Boolean),
);
</script>

<template>
    <div class="no-access" data-testid="no-access">
        <h1>{{ t('access.page.title') }}</h1>
        <p v-for="reason in reasons" :key="reason">{{ reason }}</p>
        <p>{{ t('access.page.how') }}</p>
        <RouterLink to="/">{{ t('access.page.home') }}</RouterLink>
    </div>
</template>

<style scoped>
.no-access {
    text-align: center;
    padding: 60px 0;
    color: var(--el-text-color-secondary);
}
</style>
