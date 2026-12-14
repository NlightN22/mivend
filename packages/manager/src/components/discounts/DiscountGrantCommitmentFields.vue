<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvSelect, MvNotice, MvTextarea } from '@mivend/ui-kit';
import { fetchCounterpartyContractTerms, type ContractView } from '../../api/contracts';
import { fetchContractCommitments, type CommitmentView } from '../../api/contractCommitments';
import { fetchCounterpartyParty } from '../../api/specialTermsParties';
import { useAuthStore } from '../../stores/auth';
import CommitmentFormModal from '../contracts/CommitmentFormModal.vue';
import { formatDecimal } from '../contracts/contractFormat';

const MAX_PICKER_COUNTERPARTIES = 20;

// initialContractNumber restores the picked contract of a saved commitment.
const props = defineProps<{
    counterpartyIds: string[];
    initialContractNumber?: string | null;
    // A template may leave no place for a link; the exception reason stays.
    hideLink?: boolean;
}>();
const commitmentId = defineModel<string>('commitmentId', { default: '' });
const reason = defineModel<string>('reason', { default: '' });

const { t } = useI18n();
const auth = useAuthStore();
const canCreate = computed(() => auth.hasPermission('ManageContracts'));
const creating = ref(false);
const contracts = ref<ContractView[]>([]);
const contractId = ref('');
const commitments = ref<CommitmentView[]>([]);
const loadFailed = ref(false);

const contract = computed(() => contracts.value.find(c => c.id === contractId.value));

const pickerAvailable = computed(
    () =>
        props.counterpartyIds.length > 0 &&
        props.counterpartyIds.length <= MAX_PICKER_COUNTERPARTIES,
);

function commitmentLabel(c: CommitmentView): string {
    const money = c.kind === 'amount' ? c.currency : null;
    return [
        c.number,
        t(`contracts.commitments.kind.${c.kind}`),
        t(`contracts.commitments.scope.${c.scope}`),
        formatDecimal(c.target, money),
    ].join(' · ');
}

// The only active contract of the single counterparty, or its main one.
async function defaultContract(
    active: Array<{ id: string; erpId: string | null }>,
): Promise<string | null> {
    if (props.counterpartyIds.length !== 1) return null;
    if (active.length < 2) return active[0]?.id ?? null;
    const { mainContractId } = await fetchCounterpartyParty(props.counterpartyIds[0]);
    return active.find(c => !!c.erpId && c.erpId === mainContractId)?.id ?? null;
}

let generation = 0;

async function loadContracts(initial = false): Promise<void> {
    const mine = ++generation;
    creating.value = false;
    contractId.value = '';
    const saved = initial ? commitmentId.value : '';
    commitmentId.value = saved;
    commitments.value = [];
    contracts.value = [];
    loadFailed.value = false;
    if (!pickerAvailable.value) return;
    try {
        const lists = await Promise.all(props.counterpartyIds.map(fetchCounterpartyContractTerms));
        if (mine !== generation) return;
        const active = lists.flat().filter(c => c.isActive);
        contracts.value = active;
        const found = saved && contracts.value.find(c => c.number === props.initialContractNumber);
        if (found) return await loadCommitments(found.id);
        // A saved draft or a written reason stays as the author left it.
        if (saved || reason.value || (initial && props.initialContractNumber)) return;
        const preset = await defaultContract(active);
        if (preset && mine === generation && !contractId.value) await loadCommitments(preset);
    } catch {
        loadFailed.value = true;
    }
}

async function loadCommitments(id: string): Promise<void> {
    contractId.value = id;
    commitments.value = id ? (await fetchContractCommitments(id)).filter(c => c.isActive) : [];
}

async function pickContract(id: string): Promise<void> {
    commitmentId.value = '';
    await loadCommitments(id);
}

function pickCommitment(id: string): void {
    commitmentId.value = id;
    if (id) reason.value = '';
}

function created(commitment: CommitmentView): void {
    creating.value = false;
    commitments.value = [...commitments.value, commitment];
    pickCommitment(commitment.id);
}

watch(
    () => props.counterpartyIds.join(','),
    () => loadContracts(),
);
void loadContracts(true);
</script>

<template>
    <div class="discount-grant-commitment">
        <template v-if="pickerAvailable && !hideLink">
            <label>
                {{ t('discounts.form.contract') }}
                <MvSelect
                    :model-value="contractId"
                    :options="[
                        { value: '', label: t('discounts.form.noContract') },
                        ...contracts.map(c => ({ value: c.id, label: `${c.number} · ${c.name}` })),
                    ]"
                    @update:model-value="pickContract"
                />
            </label>
            <label v-if="contractId">
                {{ t('discounts.form.commitment') }}
                <MvSelect
                    :model-value="commitmentId"
                    :options="[
                        { value: '', label: t('discounts.form.noCommitment') },
                        ...commitments.map(c => ({
                            value: c.id,
                            label: commitmentLabel(c),
                        })),
                    ]"
                    @update:model-value="pickCommitment"
                />
            </label>
            <MvButton
                v-if="contract && canCreate"
                variant="secondary"
                native-type="button"
                data-testid="grant-commitment-create"
                @click="creating = true"
                >{{ t('discounts.form.createCommitment') }}</MvButton
            >
            <CommitmentFormModal
                v-if="creating && contract"
                :contract="contract"
                :commitment="null"
                @close="creating = false"
                @saved="created"
            />
            <MvNotice v-if="loadFailed" variant="error">{{
                t('discounts.form.contractsFailed')
            }}</MvNotice>
        </template>
        <MvNotice v-else-if="!hideLink" variant="info">{{
            t('discounts.form.commitmentNeedsCustomers')
        }}</MvNotice>
        <label v-if="!commitmentId">
            {{ t('discounts.form.commitmentException') }}
            <span class="discount-grant-commitment__hint">{{
                t('discounts.form.commitmentExceptionHint')
            }}</span>
            <MvTextarea v-model="reason" :rows="2" :maxlength="500" />
        </label>
    </div>
</template>

<style scoped>
.discount-grant-commitment {
    display: flex;
    flex-direction: column;
    gap: var(--mv-space-3, 12px);
}
.discount-grant-commitment > button {
    align-self: flex-start;
}
.discount-grant-commitment label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-weight: 800;
    color: var(--el-text-color-secondary);
}

.discount-grant-commitment__hint {
    font-size: 11px;
    text-transform: none;
    font-weight: 400;
    color: var(--el-text-color-secondary);
}
</style>
