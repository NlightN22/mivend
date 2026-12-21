<script setup lang="ts">
import { computed, nextTick, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import {
    isCommercialSetupPath,
    visibleCommercialSetupTabs,
    visibleCommercialTermsTabs,
} from '../../api/commercialTerms';

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const has = (p: string): boolean => authStore.hasPermission(p);
const tabs = computed(() => visibleCommercialTermsTabs(has));
const setupTabs = computed(() => visibleCommercialSetupTabs(has));
const inSetup = computed(() => isCommercialSetupPath(route.path));
const isActive = (key: string, path: string): boolean =>
    key === 'setup' ? inSetup.value : path === route.path;
const isSubActive = (path: string): boolean =>
    route.path === path || route.path.startsWith(`${path}/`);

onMounted(() =>
    nextTick(() =>
        document
            .querySelector('.commercial-tabs__tab--active')
            ?.scrollIntoView?.({ block: 'nearest', inline: 'center' }),
    ),
);
</script>

<template>
    <nav class="commercial-tabs" :aria-label="t('commercialTerms.title')">
        <RouterLink
            v-for="tab in tabs"
            :key="tab.key"
            :to="tab.path"
            class="commercial-tabs__tab"
            :class="{ 'commercial-tabs__tab--active': isActive(tab.key, tab.path) }"
            :aria-current="isActive(tab.key, tab.path) ? 'page' : undefined"
            :data-testid="`commercial-tab-${tab.key}`"
            >{{ t(tab.labelKey) }}</RouterLink
        >
    </nav>
    <nav
        v-if="inSetup"
        class="commercial-setup"
        :aria-label="t('commercialTerms.tabs.setup')"
        data-testid="commercial-setup-tabs"
    >
        <RouterLink
            v-for="tab in setupTabs"
            :key="tab.key"
            :to="tab.path"
            class="commercial-setup__tab"
            :class="{ 'commercial-setup__tab--active': isSubActive(tab.path) }"
            :aria-current="isSubActive(tab.path) ? 'page' : undefined"
            :data-testid="`setup-tab-${tab.key}`"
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

.commercial-setup {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
}

.commercial-setup__tab {
    padding: 4px 12px;
    border: 1px solid var(--app-nav-border);
    border-radius: 999px;
    color: var(--app-text-grey);
    font-size: 13px;
    font-weight: 600;
    text-decoration: none;
}

.commercial-setup__tab--active {
    border-color: var(--app-brand-fill);
    color: var(--app-nav-accent);
}

@media (max-width: 768px) {
    .commercial-tabs {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: thin;
    }

    .commercial-tabs__tab {
        flex: 0 0 auto;
        white-space: nowrap;
    }
}
</style>
