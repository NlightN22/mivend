<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import {
    MvButton,
    MvErrorState,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvPanel,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { fetchPartnerCounterparties } from '../../api/partners';
import { useAuthStore } from '../../stores/auth';
import { usePartnerCommitmentTree } from '../../composables/usePartnerCommitmentTree';
import { coverageOf, emptyPart } from '../../utils/partnerCommitmentDraft';
import { formatCommitmentValue, formatTerm } from '../../components/contracts/contractFormat';
import CommitmentHeaderModal from '../../components/partners/commitment/CommitmentHeaderModal.vue';
import CommitmentWarnings from '../../components/partners/commitment/CommitmentWarnings.vue';
import CounterpartyShare from '../../components/partners/commitment/CounterpartyShare.vue';
import CoverageLine from '../../components/partners/commitment/CoverageLine.vue';
import FactLine from '../../components/partners/commitment/FactLine.vue';

const COUNTERPARTY_OPTIONS = 200;

const { t } = useI18n();
const route = useRoute();
const partnerId = computed(() => String(route.params.id));
const state = usePartnerCommitmentTree(() => String(route.params.commitmentId));
const { tree, parts, reason, loading, failed, saving, failure, dirty, complete } = state;
const canManage = useAuthStore().hasPermission('ManageContracts');

const header = computed(() => tree.value?.commitment ?? null);
const editable = computed(
    () => canManage && header.value?.status !== 'cancelled' && !tree.value?.partiallyVisible,
);
const coverage = computed(() => coverageOf(header.value?.target ?? '0', parts.value));
const editing = ref(false);
const cancelling = ref(false);
function confirmCancel(): void {
    cancelling.value = false;
    void state.cancel();
}
const counterparties = ref<{ value: string; label: string }[]>([]);
const nodeOf = (sourceId: string | null) => tree.value?.parts.find(p => p.id === sourceId) ?? null;

onMounted(async () => {
    try {
        const found = await fetchPartnerCounterparties(partnerId.value, COUNTERPARTY_OPTIONS, 0);
        counterparties.value = found.items.map(c => ({
            value: String(c.counterpartyId),
            label: c.name,
        }));
    } catch (e) {
        console.warn('[partner commitment] could not load the counterparties:', e);
    }
});

function headerSaved(): void {
    editing.value = false;
    void state.reload();
}
</script>

<template>
    <div class="commitment-page">
        <RouterLink :to="`/partners/${partnerId}?tab=finance`">{{
            t('partnerCommitmentTree.back')
        }}</RouterLink>
        <MvErrorState
            v-if="failed"
            :title="t('partnerCommitmentTree.loadFailed')"
            :retry-label="t('partnerCommitmentTree.action.retry')"
            @retry="state.reload"
        />
        <MvSkeleton v-else-if="loading && !tree" />
        <p v-else-if="!tree || !header">{{ t('partnerCommitmentTree.errors.notFound') }}</p>
        <template v-else>
            <header class="commitment-page__head">
                <h1>{{ t('partnerCommitmentTree.number', { number: header.number }) }}</h1>
                <MvStatusBadge :variant="header.status === 'effective' ? 'success' : 'neutral'">{{
                    t(`partnerCommitmentTree.status.${header.status}`)
                }}</MvStatusBadge>
            </header>
            <CommitmentWarnings :commitment="header" />
            <MvPanel :title="t('partnerCommitmentTree.partnerLevel')">
                <template v-if="editable" #header-actions>
                    <MvButton size="sm" variant="secondary" @click="editing = true">{{
                        t('partnerCommitmentTree.action.edit')
                    }}</MvButton>
                </template>
                <div class="commitment-page__summary">
                    <strong>{{
                        formatCommitmentValue(header.target, header.kind, header.currency ?? null)
                    }}</strong>
                    <span
                        >{{ t(`partnerCommitmentTree.kind.${header.kind}`) }} ·
                        {{ t(`partnerCommitmentTree.scope.${header.scope}`) }} ·
                        {{ t(`partnerCommitmentTree.mode.${header.mode}`) }} ·
                        {{ formatTerm(header.validFrom, header.validTo) }}</span
                    >
                    <CoverageLine
                        v-if="!tree.partiallyVisible"
                        :coverage="coverage"
                        :kind="header.kind"
                        :currency="header.currency"
                    />
                    <FactLine :fact="tree.fact" :kind="header.kind" :currency="header.currency" />
                </div>
            </MvPanel>
            <MvNotice v-if="tree.partiallyVisible" variant="warning">{{
                t('partnerCommitmentTree.partial')
            }}</MvNotice>
            <CounterpartyShare
                v-for="part in parts"
                :key="part.uid"
                :part="part"
                :node="nodeOf(part.sourceId)"
                :counterparties="counterparties"
                :kind="header.kind"
                :currency="header.currency"
                :editable="editable"
                @remove="parts.splice(parts.indexOf(part), 1)"
            />
            <p v-if="!parts.length" class="commitment-page__empty">
                {{ t('partnerCommitmentTree.noParts') }}
            </p>
            <template v-if="editable">
                <div>
                    <MvButton
                        variant="secondary"
                        data-testid="partner-commitment-add-counterparty"
                        @click="parts.push(emptyPart())"
                        >{{ t('partnerCommitmentTree.action.addCounterparty') }}</MvButton
                    >
                </div>
                <MvFormField :label="t('partnerCommitmentTree.field.reason')">
                    <MvInput v-model="reason" />
                </MvFormField>
                <MvNotice v-if="failure" variant="error">{{ failure }}</MvNotice>
                <div class="commitment-page__actions">
                    <MvButton
                        :loading="saving"
                        :disabled="!dirty || !complete"
                        data-testid="partner-commitment-save"
                        @click="state.save"
                        >{{ t('partnerCommitmentTree.action.saveDistribution') }}</MvButton
                    >
                    <MvButton
                        v-if="header.status === 'draft'"
                        :disabled="dirty || saving || coverage.undistributed > 0"
                        data-testid="partner-commitment-activate"
                        @click="state.activate"
                        >{{ t('partnerCommitmentTree.action.activate') }}</MvButton
                    >
                    <MvButton variant="secondary" :disabled="saving" @click="cancelling = true">{{
                        t('partnerCommitmentTree.action.cancel')
                    }}</MvButton>
                </div>
            </template>
            <MvModal
                v-if="cancelling"
                :close-label="t('partnerCommitmentTree.action.close')"
                :title="t('partnerCommitmentTree.action.cancel')"
                @close="cancelling = false"
            >
                <p>{{ t('partnerCommitmentTree.cancelHint') }}</p>
                <div class="commitment-page__actions">
                    <MvButton variant="secondary" @click="cancelling = false">{{
                        t('partnerCommitmentTree.action.close')
                    }}</MvButton>
                    <MvButton
                        data-testid="partner-commitment-cancel-confirm"
                        @click="confirmCancel"
                        >{{ t('partnerCommitmentTree.action.cancel') }}</MvButton
                    >
                </div>
            </MvModal>
            <CommitmentHeaderModal
                v-if="editing"
                :partner-id="partnerId"
                :commitment="header"
                @close="editing = false"
                @saved="headerSaved"
            />
        </template>
    </div>
</template>

<style scoped>
.commitment-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
}

.commitment-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.commitment-page__head h1 {
    margin: 0;
}

.commitment-page__summary {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.commitment-page__empty {
    margin: 0;
    color: var(--el-text-color-secondary);
}

.commitment-page__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
</style>
