<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { visibleCommercialTermsTabs } from '../../api/commercialTerms';

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const tabs = computed(() => visibleCommercialTermsTabs(p => authStore.hasPermission(p)));
</script>

<template>
    <nav class="commercial-tabs" :aria-label="t('commercialTerms.title')">
        <RouterLink
            v-for="tab in tabs"
            :key="tab.key"
            :to="tab.path"
            class="commercial-tabs__tab"
            :class="{ 'commercial-tabs__tab--active': tab.path === route.path }"
            :aria-current="tab.path === route.path ? 'page' : undefined"
            :data-testid="`commercial-tab-${tab.key}`"
            >{{ t(tab.labelKey) }}</RouterLink
        >
    </nav>
</template>

<style scoped>
.commercial-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--el-border-color);
}

.commercial-tabs__tab {
    padding: 8px 16px;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    color: var(--el-text-color-secondary);
    font-weight: 600;
    text-decoration: none;
}

.commercial-tabs__tab--active {
    border-bottom-color: var(--el-color-primary);
    color: var(--el-text-color-primary);
}
</style>
