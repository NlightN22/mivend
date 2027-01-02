<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { tabFromQuery, visibleDefectTabs, type DefectTab } from '../../api/partnerDefects';
import { usePartnerDefectCounts } from '../../composables/usePartnerDefectCounts';
import UnmanagedPartnersTab from '../../components/partners/UnmanagedPartnersTab.vue';
import PortalUsersWithoutPartnerTab from '../../components/partners/PortalUsersWithoutPartnerTab.vue';
import SimilarNamePartnersTab from '../../components/partners/SimilarNamePartnersTab.vue';
import NotReadyCounterpartiesTab from '../../components/partners/NotReadyCounterpartiesTab.vue';
import SiteDefectsTab from '../../components/partners/SiteDefectsTab.vue';
import TaxIdDefectsTab from '../../components/partners/TaxIdDefectsTab.vue';
import CreditTermGapsTab from '../../components/partners/CreditTermGapsTab.vue';
import ContractDefectsTab from '../../components/partners/ContractDefectsTab.vue';
import BranchlessCounterpartiesTab from '../../components/partners/BranchlessCounterpartiesTab.vue';
import HierarchyGapsTab from '../../components/partners/HierarchyGapsTab.vue';

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const administratorId = computed(() => authStore.administrator?.id ?? 'anonymous');
const tabs = visibleDefectTabs(permission => authStore.hasPermission(permission));
const counts = usePartnerDefectCounts(tabs);
const active = computed<DefectTab>(() => tabFromQuery(route.query.tab, tabs));
const KEYS: Record<DefectTab, string> = {
    unmanaged: 'partners.defects.tabs.unmanaged',
    'portal-users': 'partners.defects.tabs.portalUsers',
    'tax-id': 'partners.defects.tabs.taxId',
    'not-ready': 'partners.defects.tabs.notReady',
    sites: 'partners.defects.tabs.sites',
    similar: 'partners.defects.tabs.similar',
    hierarchy: 'partners.defects.tabs.hierarchy',
    'credit-terms': 'partners.defects.tabs.creditTerms',
    contracts: 'partners.defects.tabs.contracts',
    branchless: 'partners.defects.tabs.branchless',
};
const HINTS: Record<DefectTab, string> = {
    unmanaged: 'partners.defects.unmanaged.hint',
    'portal-users': 'partners.defects.portalUsers.hint',
    'tax-id': 'partners.taxIdDefects.hint',
    'not-ready': 'partners.notReady.hint',
    sites: 'partners.sites.defects.hint',
    similar: 'partners.defects.similar.hint',
    hierarchy: 'partners.defects.hierarchy.hint',
    'credit-terms': 'partners.defects.creditTerms.hint',
    contracts: 'contractDefects.hint',
    branchless: 'partners.defects.branchless.hint',
};
</script>

<template>
    <div>
        <div class="partner-defects__header">
            <div class="partner-defects__breadcrumb">
                {{ t('shell.nav.clientBase') }} / {{ t('partners.defects.breadcrumb') }}
            </div>
            <h1 class="partner-defects__title">
                {{ t('partners.defects.title') }}
                <GlossaryHint term="dataQuality" />
            </h1>
        </div>
        <nav class="partner-defects__tabs" :aria-label="t('partners.defects.title')">
            <RouterLink
                v-for="tab in tabs"
                :key="tab"
                :to="{ path: '/partners/defects', query: { tab } }"
                class="partner-defects__tab"
                :class="{ 'partner-defects__tab--active': tab === active }"
                :aria-current="tab === active ? 'page' : undefined"
            >
                {{ t(KEYS[tab]) }}
                <span v-if="counts[tab] !== null" class="partner-defects__count">{{
                    counts[tab]
                }}</span>
            </RouterLink>
        </nav>
        <p class="partner-defects__hint">{{ t(HINTS[active]) }}</p>
        <UnmanagedPartnersTab v-if="active === 'unmanaged'" :administrator-id="administratorId" />
        <PortalUsersWithoutPartnerTab
            v-else-if="active === 'portal-users'"
            :administrator-id="administratorId"
        />
        <SimilarNamePartnersTab
            v-else-if="active === 'similar'"
            :administrator-id="administratorId"
        />
        <NotReadyCounterpartiesTab
            v-else-if="active === 'not-ready'"
            :administrator-id="administratorId"
        />
        <HierarchyGapsTab v-else-if="active === 'hierarchy'" :administrator-id="administratorId" />
        <CreditTermGapsTab
            v-else-if="active === 'credit-terms'"
            :administrator-id="administratorId"
        />
        <ContractDefectsTab
            v-else-if="active === 'contracts'"
            :administrator-id="administratorId"
        />
        <BranchlessCounterpartiesTab
            v-else-if="active === 'branchless'"
            :administrator-id="administratorId"
        />
        <SiteDefectsTab v-else-if="active === 'sites'" :administrator-id="administratorId" />
        <TaxIdDefectsTab v-else :administrator-id="administratorId" />
    </div>
</template>

<style scoped>
.partner-defects__header {
    margin-bottom: 14px;
}

.partner-defects__breadcrumb,
.partner-defects__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
}

.partner-defects__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.partner-defects__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.partner-defects__tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--el-border-color);
}

.partner-defects__tab {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    color: var(--el-text-color-secondary);
    font-weight: 600;
    text-decoration: none;
}

.partner-defects__tab--active {
    border-bottom-color: var(--el-color-primary);
    color: var(--el-text-color-primary);
}

.partner-defects__count {
    padding: 0 8px;
    border-radius: 10px;
    background: var(--el-fill-color);
    font-size: 12px;
}

@media (max-width: 800px) {
    .partner-defects__breadcrumb {
        display: none;
    }

    .partner-defects__title {
        font-size: 22px;
    }
}
</style>
