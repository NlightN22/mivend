<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import type { LimitChangeRequestView } from '../../api/contractLimitChange';
import { fetchCounterpartyContractTerms, type ContractView } from '../../api/contracts';
import { fetchManagerOptions, type ManagerOption } from '../../api/orders';
import { useContractAmendments } from '../../composables/useContractAmendments';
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
import ContractLimitRequestsPanel from '../../components/contracts/limit/ContractLimitRequestsPanel.vue';
import LimitChangeModal from '../../components/contracts/limit/LimitChangeModal.vue';
import ContractTermsPanel from '../../components/contracts/ContractTermsPanel.vue';
import EntityChangeJournalTable from '../../components/change-journal/EntityChangeJournalTable.vue';

const { t } = useI18n();
const route = useRoute();
const auth = useAuthStore();
const canManage = computed(() => auth.hasPermission('ManageContracts'));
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
const brandName = useContractBrandName(() => card.contract.value?.brandManufacturerId ?? null);

const dialog = ref<'edit' | 'renew' | 'limit' | null>(null);
const siblings = ref<ContractView[]>([]);
const managers = ref<ManagerOption[]>([]);
const notice = ref('');

async function openEdit(): Promise<void> {
    const c = card.contract.value;
    if (!c) return;
    siblings.value = await fetchCounterpartyContractTerms(c.counterpartyId).catch(() => []);
    dialog.value = 'edit';
}

async function openLimit(): Promise<void> {
    const c = card.contract.value;
    if (!c) return;
    siblings.value = await fetchCounterpartyContractTerms(c.counterpartyId).catch(() => []);
    dialog.value = 'limit';
}

async function limitSent(request: LimitChangeRequestView): Promise<void> {
    dialog.value = null;
    notice.value = t('contracts.limit.sent', { number: request.number });
    await limitRequests.reload();
}

async function changed(next: ContractView, message = ''): Promise<void> {
    dialog.value = null;
    card.replace(next);
    notice.value = message;
    await Promise.all([amendments.reload(), commitments.reload()]);
}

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
                :can-request-limit="canRequestLimit"
                @edit="openEdit"
                @renew="dialog = 'renew'"
                @limit="openLimit"
            />
            <MvNotice v-if="notice" variant="success">{{ notice }}</MvNotice>
            <ContractTermsPanel
                :contract="card.contract.value"
                :lookups="lookups"
                :brand-name="brandName"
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
            <LimitChangeModal
                v-if="dialog === 'limit'"
                :contract="card.contract.value"
                :siblings="siblings"
                @close="dialog = null"
                @sent="limitSent"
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
