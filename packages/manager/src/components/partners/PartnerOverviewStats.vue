<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvInDevelopment, MvPanel } from '@mivend/ui-kit';
import type { PartnerTab } from '../../api/partnerCardTabs';

const props = defineProps<{
    tabs: readonly PartnerTab[];
    linkFor: (tab: PartnerTab) => RouteLocationRaw;
    counterparties: number;
    sites: number | null;
    contracts: number | null;
    portalUsers: number | null;
    portalUsersPartial: boolean;
}>();
const { t } = useI18n();
const portalValue = computed(() =>
    props.portalUsers === null ? '—' : `${props.portalUsers}${props.portalUsersPartial ? '+' : ''}`,
);
const counts = computed(() => [
    { tab: 'structure' as const, key: 'structure', value: String(props.counterparties) },
    {
        tab: 'structure' as const,
        key: 'contracts',
        value: props.contracts === null ? '—' : String(props.contracts),
    },
    {
        tab: 'sites' as const,
        key: 'sites',
        value: props.sites === null ? '—' : String(props.sites),
    },
    ...(props.tabs.includes('portal')
        ? [{ tab: 'portal' as const, key: 'portal', value: portalValue.value }]
        : []),
]);
</script>

<template>
    <MvPanel :title="t('partners.overview.summary')" data-testid="partner-stats">
        <ul class="partner-stats">
            <li v-for="c in counts" :key="c.key">
                <RouterLink :to="linkFor(c.tab)" class="partner-stats__tile">
                    <strong>{{ c.value }}</strong>
                    <span>{{ t(`partners.overview.counts.${c.key}`) }}</span>
                </RouterLink>
            </li>
            <li class="partner-stats__tile" data-testid="partner-quality">
                <MvInDevelopment :badge="t('common.inDevelopment')" />
                <span>{{ t('partners.view.overview.quality') }}</span>
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.partner-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 12px;
    list-style: none;
    margin: 0;
    padding: 0;
}

.partner-stats__tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 16px;
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-md, 12px);
    color: inherit;
    text-decoration: none;
}

.partner-stats__tile strong {
    font-size: 22px;
}

.partner-stats__tile span {
    color: var(--app-text-grey);
    font-size: 13px;
}

a.partner-stats__tile:hover,
a.partner-stats__tile:focus-visible {
    border-color: var(--el-color-primary);
}
</style>
