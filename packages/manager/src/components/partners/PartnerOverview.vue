<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvPanel } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { attentionIssues, type PartnerTab } from '../../api/partnerCardTabs';
import type { PartnerCardData } from '../../api/partners';
import { reviewReasonKey } from '../../api/partnerStructure';
import SalesDynamicsPanel from '../sales-dynamics/SalesDynamicsPanel.vue';
import PartnerForm from './PartnerForm.vue';
import PartnerLifecycleBlock from './PartnerLifecycleBlock.vue';
import PartnerOverviewCredit from './PartnerOverviewCredit.vue';
import PartnerOverviewEvents from './PartnerOverviewEvents.vue';
import PartnerOverviewPortal from './PartnerOverviewPortal.vue';
import PartnerOverviewSites from './PartnerOverviewSites.vue';
import PartnerOverviewTerritories from './PartnerOverviewTerritories.vue';
import PartnerOverviewStats from './PartnerOverviewStats.vue';
import PartnerOverviewStructure from './PartnerOverviewStructure.vue';
import PartnerPriceType from './PartnerPriceType.vue';
import PartnerResponsible from './PartnerResponsible.vue';

const props = defineProps<{
    partner: PartnerCardData;
    canEdit: boolean;
    tabs: readonly PartnerTab[];
    linkFor: (tab: PartnerTab) => RouteLocationRaw;
    sites: number | null;
    contracts: number | null;
    portalUsers: number | null;
    portalUsersPartial: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const auth = useAuthStore();
const canReadTerritories = auth.hasPermission('ReadTerritories');
const canReadAnalytics = auth.hasPermission('ReadAnalytics');
const issues = computed(() => attentionIssues(props.partner, props.sites));
</script>

<template>
    <div class="partner-overview">
        <MvPanel v-if="issues.length" data-testid="partner-attention">
            <h2 class="partner-overview__title">{{ t('partners.overview.attention') }}</h2>
            <ul class="partner-overview__issues">
                <li v-for="issue in issues" :key="issue">
                    <template v-if="issue === 'review'">{{
                        t('partners.overview.issues.review', {
                            reason: t(reviewReasonKey(partner.reviewReason ?? '')),
                        })
                    }}</template>
                    <template v-else>{{ t(`partners.overview.issues.${issue}`) }}</template>
                </li>
            </ul>
        </MvPanel>
        <PartnerOverviewStats
            :tabs="tabs"
            :link-for="linkFor"
            :counterparties="partner.counterpartyCount"
            :sites="sites"
            :contracts="contracts"
            :portal-users="portalUsers"
            :portal-users-partial="portalUsersPartial"
        />
        <SalesDynamicsPanel v-if="canReadAnalytics" subject="partner" :id="String(partner.id)" />
        <div class="partner-overview__grid">
            <PartnerResponsible
                v-if="!partner.limitedView"
                :partner="partner"
                :can-edit="canEdit"
                @saved="emit('saved')"
            />
            <PartnerPriceType
                v-if="!partner.limitedView"
                :partner-id="partner.id"
                :can-edit="canEdit"
            />
            <PartnerOverviewCredit
                v-if="tabs.includes('finance') && !partner.limitedView"
                :partner-id="partner.id"
                :finance-link="linkFor('finance')"
            />
            <PartnerOverviewPortal
                v-if="tabs.includes('portal')"
                :users="portalUsers"
                :partial="portalUsersPartial"
                :portal-link="linkFor('portal')"
            />
        </div>
        <PartnerLifecycleBlock
            v-if="!partner.limitedView"
            :partner-id="partner.id"
            :can-record="canEdit"
        />
        <div class="partner-overview__grid">
            <PartnerOverviewStructure
                :partner-id="partner.id"
                :structure-link="linkFor('structure')"
            />
            <PartnerOverviewSites :partner-id="partner.id" :sites-link="linkFor('sites')" />
            <PartnerOverviewTerritories v-if="canReadTerritories" :partner-id="partner.id" />
            <PartnerOverviewEvents
                v-if="tabs.includes('history')"
                :partner-id="partner.id"
                :history-link="linkFor('history')"
            />
        </div>
        <PartnerForm
            :partner="partner"
            :can-edit="canEdit"
            @saved="emit('saved')"
            @cancel="emit('saved')"
        />
    </div>
</template>

<style scoped>
.partner-overview {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.partner-overview__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 16px;
    align-items: start;
}

.partner-overview__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-overview__issues {
    margin: 0;
    padding-left: 20px;
}
</style>
