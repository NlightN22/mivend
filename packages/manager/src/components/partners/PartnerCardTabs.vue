<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import type { PartnerTab } from '../../api/partnerCardTabs';

defineProps<{
    tabs: readonly PartnerTab[];
    active: PartnerTab;
    linkFor: (tab: PartnerTab) => RouteLocationRaw;
}>();
const { t } = useI18n();
</script>

<template>
    <nav class="partner-tabs" :aria-label="t('partners.card.tabs.label')">
        <RouterLink
            v-for="tab in tabs"
            :key="tab"
            :to="linkFor(tab)"
            class="partner-tabs__tab"
            :class="{ 'partner-tabs__tab--active': tab === active }"
            :aria-current="tab === active ? 'page' : undefined"
            >{{ t(`partners.card.tabs.${tab}`) }}</RouterLink
        >
    </nav>
</template>

<style scoped>
.partner-tabs {
    display: flex;
    flex-wrap: nowrap;
    gap: 4px;
    overflow-x: auto;
    border-bottom: 1px solid var(--el-border-color);
}

.partner-tabs__tab {
    flex: 0 0 auto;
    padding: 8px 16px;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    color: var(--el-text-color-secondary);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
}

.partner-tabs__tab:hover,
.partner-tabs__tab:focus-visible {
    color: var(--el-text-color-primary);
}

.partner-tabs__tab--active {
    border-bottom-color: var(--el-color-primary);
    color: var(--el-text-color-primary);
}
</style>
