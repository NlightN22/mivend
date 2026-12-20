<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import type { SelectOption } from '@mivend/ui-kit';
import type { PartnerCommitmentTree } from '../../../api/partnerCommitmentTree';
import { fetchCounterpartyContractTerms } from '../../../api/contracts';
import { coverageOf, emptyContract, type DraftPart } from '../../../utils/partnerCommitmentDraft';
import ContractShareRow from './ContractShareRow.vue';
import CoverageLine from './CoverageLine.vue';
import FactLine from './FactLine.vue';
import ScopeFields from './ScopeFields.vue';

const props = defineProps<{
    part: DraftPart;
    node: PartnerCommitmentTree['parts'][number] | null;
    counterparties: SelectOption[];
    kind: string;
    currency: string | null;
    editable: boolean;
}>();
defineEmits<{ remove: [] }>();
const { t } = useI18n();

const loaded = ref<SelectOption[]>([]);
const contractsFailed = ref(false);
watch(
    () => props.part.counterpartyId,
    async id => {
        loaded.value = [];
        contractsFailed.value = false;
        if (!id) return;
        try {
            const rows = await fetchCounterpartyContractTerms(id);
            if (id !== props.part.counterpartyId) return;
            loaded.value = rows.map(c => ({ value: c.id, label: `${c.number} · ${c.name}` }));
        } catch (e) {
            console.warn('[partner commitment] could not load the contracts:', e);
            contractsFailed.value = true;
        }
    },
    { immediate: true },
);

// A stored part keeps its option even when the list does not carry it (a terminated contract).
const contracts = computed<SelectOption[]>(() => {
    const known = new Set(loaded.value.map(o => o.value));
    const stored = (props.node?.contracts ?? [])
        .filter(c => !known.has(c.contractId))
        .map(c => ({ value: c.contractId, label: `${c.contractNumber} · ${c.contractName}` }));
    return [{ value: '', label: '—' }, ...loaded.value, ...stored];
});
const names = computed<SelectOption[]>(() => {
    const node = props.node;
    const list = [{ value: '', label: '—' }, ...props.counterparties];
    return node && !list.some(o => o.value === node.counterpartyId)
        ? [...list, { value: node.counterpartyId, label: node.counterpartyName }]
        : list;
});
const coverage = computed(() => coverageOf(props.part.target, props.part.contracts));
const factOf = (sourceId: string | null): PartnerCommitmentTree['fact'] | null =>
    props.node?.contracts.find(c => c.id === sourceId)?.fact ?? null;
</script>

<template>
    <article class="branch" data-testid="partner-commitment-counterparty">
        <div class="branch__fields">
            <MvFormField :label="t('partnerCommitmentTree.field.counterparty')">
                <MvSelect v-model="part.counterpartyId" :options="names" :disabled="!editable" />
            </MvFormField>
            <ScopeFields :row="part" :disabled="!editable" />
            <MvFormField :label="t('partnerCommitmentTree.field.target')">
                <MvInput v-model="part.target" inputmode="numeric" :disabled="!editable" />
            </MvFormField>
        </div>
        <MvNotice v-if="node && !node.linked" variant="warning">{{
            t('partnerCommitmentTree.notLinked')
        }}</MvNotice>
        <CoverageLine :coverage="coverage" :kind="kind" :currency="currency" />
        <FactLine v-if="node" :fact="node.fact" :kind="kind" :currency="currency" />
        <MvNotice v-if="contractsFailed" variant="warning">{{
            t('partnerCommitmentTree.contractsFailed')
        }}</MvNotice>
        <div class="branch__contracts">
            <ContractShareRow
                v-for="row in part.contracts"
                :key="row.uid"
                :row="row"
                :contracts="contracts"
                :fact="factOf(row.sourceId)"
                :kind="kind"
                :currency="currency"
                :editable="editable"
                @remove="part.contracts.splice(part.contracts.indexOf(row), 1)"
            />
        </div>
        <div v-if="editable" class="branch__actions">
            <MvButton size="sm" variant="secondary" @click="part.contracts.push(emptyContract())">{{
                t('partnerCommitmentTree.action.addContract')
            }}</MvButton>
            <MvButton size="sm" variant="secondary" @click="$emit('remove')">{{
                t('partnerCommitmentTree.action.removeCounterparty')
            }}</MvButton>
        </div>
    </article>
</template>

<style scoped>
.branch {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    padding: 14px 16px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
}

.branch__fields {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 12px;
}

.branch__contracts {
    display: grid;
    gap: 14px;
    margin-left: 8px;
    padding-left: 14px;
    border-left: 2px solid var(--el-border-color);
}

.branch__contracts:empty {
    display: none;
}

.branch__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
</style>
