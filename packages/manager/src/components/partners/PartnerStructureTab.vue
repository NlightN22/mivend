<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvNotice } from '@mivend/ui-kit';
import type { PartnerTab } from '../../api/partnerCardTabs';
import type { PartnerCardData } from '../../api/partners';
import type { StructureKind } from '../../api/partnerStructure';
import { usePartnerPortalUsers } from '../../composables/usePartnerPortalUsers';
import PartnerCounterparties from './PartnerCounterparties.vue';
import PartnerOverviewEvents from './PartnerOverviewEvents.vue';
import PartnerStructure from './PartnerStructure.vue';
import PartnerStructureSummary from './PartnerStructureSummary.vue';

const PORTAL_PAGE = 50;
const props = defineProps<{
    partner: PartnerCardData;
    canEdit: boolean;
    canStructure: boolean;
    tabs: readonly PartnerTab[];
    linkFor: (tab: PartnerTab) => RouteLocationRaw;
}>();
const emit = defineEmits<{ changed: []; open: [kind: StructureKind] }>();
const { t } = useI18n();
const showPortal = computed(() => props.tabs.includes('portal'));
const portal = usePartnerPortalUsers(
    toRef(() => props.partner.id),
    PORTAL_PAGE,
    showPortal.value,
);
const userCounts = computed(
    () => new Map(portal.items.value.map(c => [c.counterpartyId, c.userCount])),
);
const usersTotal = computed(() => {
    if (!showPortal.value || portal.loading.value || portal.failed.value) return null;
    const sum = portal.items.value.reduce((n, c) => n + c.userCount, 0);
    return `${sum}${portal.totalItems.value > portal.items.value.length ? '+' : ''}`;
});
</script>

<template>
    <div class="structure-tab">
        <MvNotice variant="info">{{ t('partners.view.structure.notice') }}</MvNotice>
        <div class="structure-tab__grid">
            <div class="structure-tab__main">
                <PartnerCounterparties
                    :partner-id="partner.id"
                    :can-edit="canEdit"
                    :portal-users="userCounts"
                    @changed="emit('changed')"
                />
                <PartnerStructure
                    v-if="canStructure"
                    :partner="partner"
                    :counterparty-count="partner.counterpartyCount"
                    @open="emit('open', $event)"
                />
            </div>
            <div class="structure-tab__side">
                <PartnerStructureSummary
                    :counterparties="partner.counterpartyCount"
                    :users="usersTotal"
                />
                <PartnerOverviewEvents
                    v-if="tabs.includes('history')"
                    :partner-id="partner.id"
                    :history-link="linkFor('history')"
                    :title="t('partners.view.structure.changes')"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
.structure-tab,
.structure-tab__main,
.structure-tab__side {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.structure-tab__grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
    gap: 16px;
    align-items: start;
}

@media (max-width: 1100px) {
    .structure-tab__grid {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
