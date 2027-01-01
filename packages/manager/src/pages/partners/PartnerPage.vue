<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvErrorState, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { fetchPartner, type PartnerCardData } from '../../api/partners';
import type { StructureKind } from '../../api/partnerStructure';
import { useAuthStore } from '../../stores/auth';
import { usePartnerCardCounts } from '../../composables/usePartnerCardCounts';
import { usePartnerCardTabs } from '../../composables/usePartnerCardTabs';
import PartnerCardHeader from '../../components/partners/PartnerCardHeader.vue';
import PartnerCardTabs from '../../components/partners/PartnerCardTabs.vue';
import PartnerFinanceTab from '../../components/partners/PartnerFinanceTab.vue';
import PartnerOverview from '../../components/partners/PartnerOverview.vue';
import PartnerRiskTab from '../../components/partners/PartnerRiskTab.vue';
import PartnerPortalTab from '../../components/partners/PartnerPortalTab.vue';
import PartnerSitesTab from '../../components/partners/PartnerSitesTab.vue';
import PartnerStructureTab from '../../components/partners/PartnerStructureTab.vue';
import PartnerStructureDialog from '../../components/partners/PartnerStructureDialog.vue';
import PartnerStructureLog from '../../components/partners/PartnerStructureLog.vue';

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const id = computed(() => String(route.params.id));
const partner = ref<PartnerCardData | null>(null);
const loading = ref(true);
const failed = ref(false);
const formKey = ref(0);
const operation = ref<StructureKind | null>(null);
const doneOperation = ref<StructureKind | null>(null);
const canReadCommitments = computed(() => authStore.hasPermission('ReadCounterparty'));
const canReadRebate = computed(() => authStore.hasPermission('ReadRebate'));
const canManageRebate = computed(() => authStore.hasPermission('ManageRebateAgreement'));
const canManagePrograms = computed(() => authStore.hasPermission('ManageRebateProgram'));
const canEdit = computed(() => authStore.hasPermission('EditPartners'));
const canStructure = computed(() => authStore.hasPermission('ManagePartnerStructure'));
const retired = computed(() => !!partner.value && partner.value.id !== id.value);
const { tabs, active, linkFor } = usePartnerCardTabs(p => authStore.hasPermission(p));
const counts = usePartnerCardCounts(id, tabs.value.includes('portal'));

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        partner.value = await fetchPartner(id.value);
        formKey.value += 1;
    } catch (e) {
        console.warn('[partners] could not load the partner:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}

async function changed(): Promise<void> {
    await load();
    void counts.reload();
}

function finished(kind: StructureKind): void {
    operation.value = null;
    doneOperation.value = kind;
    void changed();
}

watch(id, load);
onMounted(load);
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="failed"
        :title="t('partners.card.loadFailedTitle')"
        :message="t('partners.card.loadFailedMessage')"
        @retry="load"
    />
    <MvSkeleton v-else-if="loading && !partner" />
    <div v-else-if="!partner">
        <h1>{{ t('partners.card.notFound') }}</h1>
        <RouterLink to="/partners">{{ t('partners.card.back') }}</RouterLink>
    </div>
    <div v-else-if="retired" class="partner-card">
        <div class="partner-card__breadcrumb">
            <RouterLink to="/partners">{{ t('partners.page.breadcrumb') }}</RouterLink>
        </div>
        <MvNotice variant="warning">
            {{ t('partners.card.retired') }}
            <RouterLink :to="`/partners/${partner.id}`" class="partner-card__survivor">{{
                t('partners.card.openSurvivor', { name: partner.name })
            }}</RouterLink>
        </MvNotice>
    </div>
    <div v-else class="partner-card">
        <PartnerCardHeader
            :partner="partner"
            :can-structure="canStructure"
            @operation="operation = $event"
        />
        <MvNotice v-if="doneOperation" variant="success">{{
            t(`partners.structure.done.${doneOperation}`)
        }}</MvNotice>
        <PartnerCardTabs :tabs="tabs" :active="active" :link-for="linkFor" />
        <PartnerOverview
            v-if="active === 'overview'"
            :key="formKey"
            :partner="partner"
            :can-edit="canEdit"
            :tabs="tabs"
            :link-for="linkFor"
            :sites="counts.sites.value"
            :contracts="counts.contracts.value"
            :portal-users="counts.portalUsers.value"
            :portal-users-partial="counts.portalUsersPartial.value"
            @saved="changed"
        />
        <PartnerStructureTab
            v-else-if="active === 'structure'"
            :key="`structure-${formKey}`"
            :partner="partner"
            :can-edit="canEdit"
            :can-structure="canStructure"
            :tabs="tabs"
            :link-for="linkFor"
            @changed="changed"
            @open="operation = $event"
        />
        <PartnerSitesTab
            v-else-if="active === 'sites'"
            :key="`sites-${formKey}`"
            :partner-id="partner.id"
            :can-edit="canEdit"
        />
        <PartnerFinanceTab
            v-else-if="active === 'finance'"
            :partner-id="partner.id"
            :partner-uuid="partner.uuid"
            :partner-name="partner.name"
            :can-read-commitments="canReadCommitments"
            :can-read-rebate="canReadRebate"
            :can-manage-rebate="canManageRebate"
            :can-manage-programs="canManagePrograms"
            :limited-view="partner.limitedView"
        />
        <PartnerRiskTab v-else-if="active === 'risk'" :partner-id="partner.id" />
        <PartnerPortalTab
            v-else-if="active === 'portal'"
            :partner-id="partner.id"
            :partner-name="partner.name"
        />
        <MvPanel v-else-if="active === 'history'">
            <PartnerStructureLog :key="formKey" :partner-id="partner.id" />
        </MvPanel>
        <PartnerStructureDialog
            v-if="operation"
            :kind="operation"
            :partner="{ id: partner.id, name: partner.name }"
            @close="operation = null"
            @done="finished"
        />
    </div>
</template>

<style scoped>
.partner-card {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.partner-card__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
}

.partner-card__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.partner-card__survivor {
    color: inherit;
    font-weight: 600;
}
</style>
