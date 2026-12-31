<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { creditChangeLocation } from '../../utils/creditChangeLocation';
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvNotice, MvPageHeader, MvSkeleton } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useCommitmentDecision } from '../../composables/useCommitmentDecision';
import { useContractCard } from '../../composables/useContractCard';
import { counterpartyCrumbs } from '../../utils/counterpartyCrumbs';
import { counterpartyListPath } from '../../utils/counterpartyRegistry';
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommitmentFulfilment from '../../components/contracts/CommitmentFulfilment.vue';
import CommitmentDecisionFigures from '../../components/contracts/decision/CommitmentDecisionFigures.vue';
import CommitmentDecisionForm from '../../components/contracts/decision/CommitmentDecisionForm.vue';
import CommitmentDecisionRecorded from '../../components/contracts/decision/CommitmentDecisionRecorded.vue';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const canRequestLimit = computed(
    () => auth.hasPermission('ManageContracts') && auth.hasPermission('ReadCounterpartyCredit'),
);

const contractId = (): string => String(route.params.id);
const card = useContractCard(contractId);
const decision = useCommitmentDecision(contractId, () => String(route.params.commitmentId));
const commitment = decision.commitment;

function openLimit(): void {
    const c = card.contract.value;
    const partner = card.partner.value;
    if (c && partner) void router.push(creditChangeLocation(partner.id, c.id));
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
            >
                <template #hint><GlossaryHint term="commitment" /></template>
            </MvPageHeader>
            <CommitmentFulfilment :commitment="commitment" />
            <CommitmentDecisionRecorded :commitment="commitment" />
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
                    v-if="canRequestLimit && card.partner.value"
                    variant="secondary"
                    data-testid="decision-request-limit"
                    @click="openLimit"
                    >{{ t('commitmentDecision.requestLimit') }}</MvButton
                >
                <RouterLink :to="`/contracts/${card.contract.value.id}`">{{
                    t('commitmentDecision.back')
                }}</RouterLink>
            </div>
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
