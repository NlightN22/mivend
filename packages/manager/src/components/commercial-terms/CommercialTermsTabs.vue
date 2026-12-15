<script setup lang="ts">
import { computed, nextTick, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { visibleCommercialTermsTabs } from '../../api/commercialTerms';

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const tabs = computed(() => visibleCommercialTermsTabs(p => authStore.hasPermission(p)));

onMounted(() =>
    nextTick(() =>
        document
            .querySelector('.commercial-tabs__tab--active')
            ?.scrollIntoView({ block: 'nearest', inline: 'center' }),
    ),
);
</script>

<template>
    <nav class="commercial-tabs" :aria-label="t('commercialTerms.title')">
        <template v-for="(tab, index) in tabs" :key="tab.key">
            <span
                v-if="tab.group === 'configuration' && tabs[index - 1]?.group !== 'configuration'"
                class="commercial-tabs__heading"
                >{{ t('commercialTerms.groups.configuration') }}</span
            >
            <RouterLink
                :to="tab.path"
                class="commercial-tabs__tab"
                :class="{ 'commercial-tabs__tab--active': tab.path === route.path }"
                :aria-current="tab.path === route.path ? 'page' : undefined"
                :data-testid="`commercial-tab-${tab.key}`"
                >{{ t(tab.labelKey) }}</RouterLink
            >
        </template>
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

.commercial-tabs__heading {
    align-self: center;
    margin-left: 16px;
    padding: 8px 4px 8px 16px;
    border-left: 1px solid var(--el-border-color);
    color: var(--el-text-color-secondary);
    font-size: 12px;
    text-transform: uppercase;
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

@media (max-width: 768px) {
    .commercial-tabs {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: thin;
    }

    .commercial-tabs__tab,
    .commercial-tabs__heading {
        flex: 0 0 auto;
        white-space: nowrap;
    }
}
</style>
