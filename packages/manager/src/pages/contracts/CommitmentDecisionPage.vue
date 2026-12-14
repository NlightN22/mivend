<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvNotice, MvPageHeader, MvSkeleton } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { fetchCounterpartyContractTerms, type ContractView } from '../../api/contracts';
import { useCommitmentDecision } from '../../composables/useCommitmentDecision';
import { useContractCard } from '../../composables/useContractCard';
import { counterpartyCrumbs } from '../../utils/counterpartyCrumbs';
import { counterpartyListPath } from '../../utils/counterpartyRegistry';
import CommitmentFulfilment from '../../components/contracts/CommitmentFulfilment.vue';
import CommitmentDecisionFigures from '../../components/contracts/decision/CommitmentDecisionFigures.vue';
import CommitmentDecisionForm from '../../components/contracts/decision/CommitmentDecisionForm.vue';
import CommitmentDecisionRecorded from '../../components/contracts/decision/CommitmentDecisionRecorded.vue';
import LimitChangeModal from '../../components/contracts/limit/LimitChangeModal.vue';

const { t } = useI18n();
const route = useRoute();
const auth = useAuthStore();
const canRequestLimit = computed(
    () => auth.hasPermission('ManageContracts') && auth.hasPermission('ReadCounterpartyCredit'),
);

const contractId = (): string => String(route.params.id);
const card = useContractCard(contractId);
const decision = useCommitmentDecision(contractId, () => String(route.params.commitmentId));
const commitment = decision.commitment;

const limitOpen = ref(false);
const siblings = ref<ContractView[]>([]);
const notice = ref('');

async function openLimit(): Promise<void> {
    const c = card.contract.value;
    if (!c) return;
    siblings.value = await fetchCounterpartyContractTerms(c.counterpartyId).catch(() => []);
    limitOpen.value = true;
}

function limitSent(request: { number: string }): void {
    limitOpen.value = false;
    notice.value = t('contracts.limit.sent', { number: request.number });
}
</script>

<template>
    <div class="decision-page">
        <MvSkeleton
            v-if="decision.commitments.loading.value || card.loading.value"
            height="120px"
        />
        <MvErrorState
            v-else-if="decision.commitments.failed.value || card.failed.value"
            :title="t('commitmentDecision.loadFailed')"
            :retry-label="t('commitmentDecision.retry')"
            @retry="
                () => {
                    void card.reload();
                    void decision.commitments.reload();
                }
            "
        />
        <MvNotice v-else-if="!commitment || !card.contract.value" variant="warning">{{
            t('commitmentDecision.notFound')
        }}</MvNotice>
        <template v-else>
            <MvPageHeader
                :title="t('commitmentDecision.title', { number: commitment.number })"
                :breadcrumbs="[
                    ...counterpartyCrumbs(
                        t,
                        card.partner.value,
                        {
                            id: card.contract.value.counterpartyId,
                            name: card.counterpartyName.value || card.contract.value.counterpartyId,
                        },
                        'contracts',
                        counterpartyListPath(p => auth.hasPermission(p)),
                    ),
                    {
                        label: t('contracts.title', { number: card.contract.value.number }),
                        to: `/contracts/${card.contract.value.id}`,
                    },
                ]"
            />
            <CommitmentFulfilment :commitment="commitment" />
            <CommitmentDecisionRecorded :commitment="commitment" />
            <MvNotice v-if="notice" variant="success">{{ notice }}</MvNotice>
            <MvNotice
                v-if="!decision.open.value && !commitment.fulfilment?.decisionResolution"
                variant="info"
                >{{ t('commitmentDecision.notUnreachable') }}</MvNotice
            >
            <MvNotice v-else-if="decision.open.value" variant="warning">{{
                t('commitmentDecision.intro')
            }}</MvNotice>
            <CommitmentDecisionFigures :commitment="commitment" />
            <CommitmentDecisionForm
                v-if="decision.open.value"
                :state="decision"
                @submit="decision.submit"
            />
            <div class="decision-page__actions">
                <MvButton
                    v-if="canRequestLimit"
                    variant="secondary"
                    data-testid="decision-request-limit"
                    @click="openLimit"
                    >{{ t('commitmentDecision.requestLimit') }}</MvButton
                >
                <RouterLink :to="`/contracts/${card.contract.value.id}`">{{
                    t('commitmentDecision.back')
                }}</RouterLink>
            </div>
            <LimitChangeModal
                v-if="limitOpen"
                :contract="card.contract.value"
                :siblings="siblings"
                @close="limitOpen = false"
                @sent="limitSent"
            />
        </template>
    </div>
</template>

<style scoped>
.decision-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
}

.decision-page__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
}
</style>
