<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { creditChangeLocation } from '../../utils/creditChangeLocation';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { fetchCounterpartyContractTerms, type ContractView } from '../../api/contracts';
import { fetchManagerOptions, type ManagerOption } from '../../api/orders';
import { useContractAmendments } from '../../composables/useContractAmendments';
import { useContractScanFlag } from '../../composables/useContractScanFlag';
import { fetchContractEquipmentBlock } from '../../api/contractEquipment';
import { useEquipmentBlocks } from '../../composables/useEquipmentBlocks';
import { useContractBrandName } from '../../composables/useContractBrandName';
import { useContractCard } from '../../composables/useContractCard';
import { useContractCommitments } from '../../composables/useContractCommitments';
import { useContractLimitRequests } from '../../composables/useContractLimitRequests';
import { useContractLookups } from '../../composables/useContractLookups';
import ContractAmendmentsPanel from '../../components/contracts/ContractAmendmentsPanel.vue';
import ContractCommitmentsPanel from '../../components/contracts/ContractCommitmentsPanel.vue';
import ContractFormModal from '../../components/contracts/ContractFormModal.vue';
import ContractHeader from '../../components/contracts/ContractHeader.vue';
import ContractRenewModal from '../../components/contracts/ContractRenewModal.vue';
import { formatDay } from '../../components/contracts/contractFormat';
import ContractLegalModal from '../../components/contracts/ContractLegalModal.vue';
import ContractFormsPanel from '../../components/contracts/ContractFormsPanel.vue';
import ContractLegalPanel from '../../components/contracts/ContractLegalPanel.vue';
import ContractLimitRequestsPanel from '../../components/contracts/limit/ContractLimitRequestsPanel.vue';
import EquipmentBlockPanel from '../../components/contracts/EquipmentBlockPanel.vue';
import EquipmentAnnexPanel from '../../components/contracts/EquipmentAnnexPanel.vue';
import SalesDynamicsPanel from '../../components/sales-dynamics/SalesDynamicsPanel.vue';
import ContractTermsPanel from '../../components/contracts/ContractTermsPanel.vue';
import EdoIdModal from '../../components/EdoIdModal.vue';
import { fetchCounterpartyEdoId, saveCounterpartyEdoId } from '../../api/edoId';
import EntityChangeJournalTable from '../../components/change-journal/EntityChangeJournalTable.vue';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const canManage = computed(() => auth.hasPermission('ManageContracts'));
const canOpenTemplates = computed(() => auth.hasPermission('ReadDocumentTemplate'));
const canManageFiles = computed(() => auth.hasPermission('ManageContractFiles'));
const canRequestLimit = computed(
    () => canManage.value && auth.hasPermission('ReadCounterpartyCredit'),
);
const canReadJournal = computed(() => auth.hasPermission('ReadChangeJournal'));

const id = (): string => String(route.params.id);
const card = useContractCard(id);
const amendments = useContractAmendments(id);
const commitments = useContractCommitments(id);
const limitRequests = useContractLimitRequests(id, () => canManage.value);
const lookups = useContractLookups();
const scanMissing = useContractScanFlag(() => card.contract.value);
const equipmentState = useEquipmentBlocks(
    () =>
        auth.hasPermission('ReadCounterpartyCredit') && card.contract.value?.equipmentValueMinor
            ? card.contract.value.id
            : null,
    async contractId => {
        const block = await fetchContractEquipmentBlock(contractId);
        return block ? [block] : [];
    },
);
const brandName = useContractBrandName(() => card.contract.value?.brandManufacturerId ?? null);

const dialog = ref<'edit' | 'renew' | 'legal' | 'edo' | null>(null);
const counterpartyEdoId = ref<string | null>(null);
watch(
    () => card.contract.value?.counterpartyId,
    async counterpartyId => {
        counterpartyEdoId.value = counterpartyId
            ? await fetchCounterpartyEdoId(counterpartyId).catch(() => null)
            : null;
    },
    { immediate: true },
);
const siblings = ref<ContractView[]>([]);
const managers = ref<ManagerOption[]>([]);
const notice = ref('');

async function openEdit(): Promise<void> {
    const c = card.contract.value;
    if (!c) return;
    siblings.value = await fetchCounterpartyContractTerms(c.counterpartyId).catch(() => []);
    dialog.value = 'edit';
}

function openLimit(): void {
    const c = card.contract.value;
    const partner = card.partner.value;
    if (c && partner) void router.push(creditChangeLocation(partner.id, c.id));
}

async function changed(next: ContractView, message = ''): Promise<void> {
    dialog.value = null;
    card.replace(next);
    notice.value = message;
    await Promise.all([amendments.reload(), commitments.reload()]);
}

// A link with #contract-forms opens the card scrolled to that panel once the card is drawn.
watch(
    () => [card.contract.value, route.hash] as const,
    async ([contract, hash]) => {
        if (!contract || !hash) return;
        await nextTick();
        document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
    },
    { immediate: true },
);

if (canReadJournal.value) void fetchManagerOptions().then(list => (managers.value = list));
</script>

<template>
    <div class="contract-page">
        <MvSkeleton v-if="card.loading.value" height="120px" />
        <MvErrorState
            v-else-if="card.failed.value"
            :title="t('contracts.card.loadFailed')"
            :retry-label="t('contracts.card.retry')"
            @retry="card.reload"
        />
        <MvNotice v-else-if="!card.contract.value" variant="warning">{{
            t('contracts.card.notFound')
        }}</MvNotice>
        <template v-else>
            <ContractHeader
                :contract="card.contract.value"
                :counterparty-name="card.counterpartyName.value"
                :partner="card.partner.value"
                :organization-name="lookups.organizationName(card.contract.value.organizationId)"
                :can-manage="canManage"
                :can-request-limit="canRequestLimit && !!card.partner.value"
                @edit="openEdit"
                @renew="dialog = 'renew'"
                @limit="openLimit"
            />
            <MvNotice v-if="notice" variant="success">{{ notice }}</MvNotice>
            <MvNotice v-if="scanMissing" variant="warning" data-testid="contract-no-scan">{{
                t('contracts.card.noScan')
            }}</MvNotice>
            <ContractFormsPanel
                :contract-id="card.contract.value.id"
                :counterparty-id="card.contract.value.counterpartyId"
                :amendments="amendments.items.value"
                :can-print="canManage"
                :can-open-templates="canOpenTemplates"
            />
            <ContractTermsPanel
                :contract="card.contract.value"
                :lookups="lookups"
                :brand-name="brandName"
            />
            <SalesDynamicsPanel subject="contract" :id="String(card.contract.value.id)" />
            <EquipmentBlockPanel
                :blocks="equipmentState.blocks.value"
                :failed="equipmentState.failed.value"
            />
            <EquipmentAnnexPanel
                v-if="card.contract.value.equipmentValueMinor"
                :contract="card.contract.value"
                :can-issue="canManage"
                :can-open-templates="canOpenTemplates"
            />
            <ContractLegalPanel
                :contract="card.contract.value"
                :can-manage="canManage"
                :counterparty-edo-id="counterpartyEdoId"
                @edit="dialog = 'legal'"
                @edit-edo="dialog = 'edo'"
            />
            <ContractLimitRequestsPanel v-if="canManage" :state="limitRequests" />
            <ContractCommitmentsPanel
                :contract="card.contract.value"
                :state="commitments"
                :can-manage="canManage"
                @changed="amendments.reload()"
            />
            <ContractAmendmentsPanel
                :state="amendments"
                :contract-id="card.contract.value.id"
                :can-manage-files="canManageFiles"
            />
            <MvPanel v-if="canReadJournal" :title="t('contracts.journal.title')">
                <EntityChangeJournalTable
                    entity-type="Contract"
                    :entity-id="card.contract.value.id"
                    :managers="managers"
                    url-prefix="journal."
                />
            </MvPanel>
            <ContractFormModal
                v-if="dialog === 'edit'"
                :contract="card.contract.value"
                :counterparty-id="card.contract.value.counterpartyId"
                :siblings="siblings"
                :settings="card.settings.value"
                :lookups="lookups"
                @close="dialog = null"
                @saved="changed($event)"
            />
            <ContractLegalModal
                v-if="dialog === 'legal'"
                :contract="card.contract.value"
                @close="dialog = null"
                @saved="changed($event)"
            />
            <EdoIdModal
                v-if="dialog === 'edo'"
                :title="t('contracts.legal.edo.title')"
                :initial="counterpartyEdoId"
                :save="edoId => saveCounterpartyEdoId(card.contract.value!.counterpartyId, edoId)"
                @close="dialog = null"
                @saved="
                    counterpartyEdoId = $event;
                    dialog = null;
                "
            />
            <ContractRenewModal
                v-if="dialog === 'renew'"
                :contract="card.contract.value"
                :settings="card.settings.value"
                @close="dialog = null"
                @renewed="
                    changed($event, t('contracts.renew.done', { date: formatDay($event.validTo) }))
                "
            />
        </template>
    </div>
</template>

<style scoped>
.contract-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
}
</style>
