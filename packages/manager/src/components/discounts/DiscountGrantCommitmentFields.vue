<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvSelect, MvNotice, MvTextarea } from '@mivend/ui-kit';
import { fetchCounterpartyContractTerms } from '../../api/contracts';
import { fetchContractCommitments, type CommitmentView } from '../../api/contractCommitments';
import { formatDecimal } from '../contracts/contractFormat';

const MAX_PICKER_COUNTERPARTIES = 20;

// initialContractNumber restores the picked contract of a saved commitment.
const props = defineProps<{ counterpartyIds: string[]; initialContractNumber?: string | null }>();
const commitmentId = defineModel<string>('commitmentId', { default: '' });
const reason = defineModel<string>('reason', { default: '' });

const { t } = useI18n();
const contracts = ref<{ id: string; number: string; label: string }[]>([]);
const contractId = ref('');
const commitments = ref<CommitmentView[]>([]);
const loadFailed = ref(false);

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

async function loadContracts(initial = false): Promise<void> {
    contractId.value = '';
    const saved = initial ? commitmentId.value : '';
    commitmentId.value = saved;
    commitments.value = [];
    contracts.value = [];
    loadFailed.value = false;
    if (!pickerAvailable.value) return;
    try {
        const lists = await Promise.all(props.counterpartyIds.map(fetchCounterpartyContractTerms));
        contracts.value = lists
            .flat()
            .filter(c => c.isActive)
            .map(c => ({ id: c.id, number: c.number, label: `${c.number} · ${c.name}` }));
        const found = saved && contracts.value.find(c => c.number === props.initialContractNumber);
        if (found) await loadCommitments(found.id);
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

watch(
    () => props.counterpartyIds.join(','),
    () => loadContracts(),
);
void loadContracts(true);
</script>

<template>
    <div class="discount-grant-commitment">
        <template v-if="pickerAvailable">
            <label>
                {{ t('discounts.form.contract') }}
                <MvSelect
                    :model-value="contractId"
                    :options="[
                        { value: '', label: t('discounts.form.noContract') },
                        ...contracts.map(c => ({ value: c.id, label: c.label })),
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
            <MvNotice v-if="loadFailed" variant="error">{{
                t('discounts.form.contractsFailed')
            }}</MvNotice>
        </template>
        <MvNotice v-else variant="info">{{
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
