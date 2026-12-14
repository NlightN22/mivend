<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateTimeCell, MvStatusBadge } from '@mivend/ui-kit';
import {
    addressSourceKey,
    defectKey,
    formatCoordinates,
    hasCoordinates,
    originKeys,
    type PartnerSiteItem,
} from '../../api/partnerSites';
import { counterpartyCardPath } from '../../utils/counterpartyCard';

defineProps<{ partnerId: string; site: PartnerSiteItem; canEdit: boolean }>();
defineEmits<{ unlink: [site: PartnerSiteItem] }>();
const { t } = useI18n();
</script>

<template>
    <li class="site-row">
        <div class="site-row__main">
            <span class="site-row__name">{{ site.name }}</span>
            <MvStatusBadge v-for="key in originKeys(site)" :key="key" variant="neutral">{{
                t(key)
            }}</MvStatusBadge>
            <MvStatusBadge v-if="!site.address.trim()" variant="warning">{{
                t(defectKey('NO_ADDRESS'))
            }}</MvStatusBadge>
            <span v-else class="site-row__meta">{{ site.address }}</span>
            <span class="site-row__meta">
                <MvStatusBadge v-if="!hasCoordinates(site)" variant="warning">{{
                    t(defectKey('NO_LOCATION'))
                }}</MvStatusBadge>
                <template v-else>{{ formatCoordinates(site) }}</template>
            </span>
        </div>
        <div class="site-row__facts">
            <span class="site-row__meta">{{ t(addressSourceKey(site.addressSource)) }}</span>
            <MvStatusBadge :variant="site.locationConfirmed ? 'success' : 'neutral'">{{
                t(
                    site.locationConfirmed
                        ? 'partners.sites.confirmed'
                        : 'partners.sites.unconfirmed',
                )
            }}</MvStatusBadge>
            <span class="site-row__meta">
                {{ t('partners.sites.checked') }}
                <MvDateTimeCell v-if="site.lastCheckedAt" :value="site.lastCheckedAt as string" />
                <template v-else>—</template>
            </span>
            <RouterLink
                :to="counterpartyCardPath(site.counterpartyId, partnerId)"
                class="site-row__owner"
                >{{ site.counterpartyName }}</RouterLink
            >
            <MvButton
                v-if="canEdit && site.directlyLinked"
                variant="secondary"
                @click="$emit('unlink', site)"
                >{{ t('partners.sites.remove') }}</MvButton
            >
        </div>
    </li>
</template>

<style scoped>
.site-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 24px;
    padding: 10px 0;
    border-bottom: 1px solid var(--app-border);
}

.site-row__main,
.site-row__facts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 16px;
}

.site-row__main {
    flex: 1 1 320px;
}

.site-row__name {
    font-weight: 600;
}

.site-row__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}

a.site-row__owner {
    color: var(--el-color-primary);
    text-decoration: none;
}

a.site-row__owner:hover,
a.site-row__owner:focus-visible {
    text-decoration: underline;
}
</style>
