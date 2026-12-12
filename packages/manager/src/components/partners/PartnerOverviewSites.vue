<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import { usePartnerSites } from '../../composables/usePartnerSites';

const SHOWN = 3;
const props = defineProps<{ partnerId: string; sitesLink: RouteLocationRaw }>();
const { t } = useI18n();
const state = usePartnerSites(toRef(props, 'partnerId'), SHOWN);
</script>

<template>
    <MvPanel :title="t('partners.view.overview.sites.title')" data-testid="partner-overview-sites">
        <p class="overview-sites__hint">
            {{ t('partners.view.overview.sites.linked', { n: state.totalItems.value }) }}
        </p>
        <ul class="overview-sites__list">
            <li v-for="s in state.items.value" :key="s.siteId" class="overview-sites__row">
                <span class="overview-sites__address">{{ s.address.trim() || s.name }}</span>
                <MvStatusBadge :variant="s.locationConfirmed ? 'success' : 'neutral'">{{
                    t(
                        s.locationConfirmed
                            ? 'partners.sites.confirmed'
                            : 'partners.sites.unconfirmed',
                    )
                }}</MvStatusBadge>
            </li>
        </ul>
        <RouterLink :to="sitesLink" class="overview-sites__all">{{
            t('partners.view.overview.sites.all', { n: state.totalItems.value })
        }}</RouterLink>
    </MvPanel>
</template>

<style scoped>
.overview-sites__list {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
}

.overview-sites__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.overview-sites__address {
    flex: 1 1 200px;
    overflow-wrap: anywhere;
}

.overview-sites__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.overview-sites__all {
    display: block;
    margin-top: 12px;
    color: var(--el-color-primary);
    text-decoration: none;
}
</style>
