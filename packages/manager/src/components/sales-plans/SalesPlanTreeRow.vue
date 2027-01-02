<script setup lang="ts">
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvInput, MvStatusBadge } from '@mivend/ui-kit';
import SalesPlanRowToggle from './SalesPlanRowToggle.vue';
import { useLineAmounts } from '../../composables/useLineAmounts';
import { proposalGap, remainderVariant } from '../../utils/salesPlanAmounts';
import { exceedsBase, plannedCoverage } from '../../utils/salesPlanCount';
import { isPinnedLine } from '../../utils/pinnedLine';
import { SALES_PLAN_KIND_VARIANT, type SalesPlanLine } from '../../api/salesPlans';

export interface TreeRowNode {
    line: SalesPlanLine;
    depth: number;
    expanded: boolean;
}

const props = defineProps<{
    node: TreeRowNode;
    editing: boolean;
    count: boolean;
    weight?: boolean;
    pinnedAmount?: number | null;
}>();
const emit = defineEmits<{
    toggle: [];
    'edit-amount': [minor: number];
    'edit-proposal': [minor: number];
    'open-editor': [];
    'open-allocation': [];
}>();

const { t } = useI18n();
const amounts = useLineAmounts(
    () => props.count,
    () => props.weight ?? false,
);

const money = (value: unknown): string => amounts.show(Number(value));
const totalBase = (): number | null =>
    props.node.line.totalBase === null ? null : Number(props.node.line.totalBase);
const coverage = (): string | null => plannedCoverage(Number(props.node.line.amount), totalBase());
const aboveBase = (): boolean =>
    exceedsBase(
        {
            amount: Number(props.node.line.amount),
            targetAmount: Number(props.node.line.targetAmount),
            proposalAmount:
                props.node.line.proposalAmount === null
                    ? null
                    : Number(props.node.line.proposalAmount),
        },
        totalBase(),
    );
const gap = (): number | null =>
    proposalGap(
        props.node.line.proposalAmount === null ? null : Number(props.node.line.proposalAmount),
        Number(props.node.line.amount),
    );
const signed = (value: number): string => `${value > 0 ? '+' : ''}${amounts.show(value)}`;

const pinned = (): boolean => props.pinnedAmount != null && isPinnedLine(props.node.line);
const canExpand = props.node.line.kind !== 'partner';
// Managers add partners under their line; heads and above set amounts only.
const childKind = props.node.line.kind === 'manager' ? 'partner' : null;

type Field = 'amount' | 'proposal';
const typed = ref<Record<Field, string | undefined>>({ amount: undefined, proposal: undefined });
const invalid = ref<Record<Field, boolean>>({ amount: false, proposal: false });
// A line nobody proposed for shows an empty box, never a 0 that reads as a real proposal.
function shown(field: Field): string {
    if (typed.value[field] !== undefined) return typed.value[field] as string;
    const stored = field === 'amount' ? props.node.line.amount : props.node.line.proposalAmount;
    return stored === null ? '' : amounts.toInput(Number(stored));
}
function commit(field: Field): void {
    const text = typed.value[field];
    if (text === undefined || text.trim() === '') return;
    const minor = amounts.parse(text);
    invalid.value[field] = minor === null;
    if (minor === null) return;
    typed.value[field] = undefined;
    if (field === 'amount') emit('edit-amount', minor);
    else emit('edit-proposal', minor);
}
</script>

<template>
    <tr :class="{ 'sales-plan-row--parent': canExpand }">
        <td class="sales-plan-row__subject" :style="{ '--depth': node.depth }">
            <div class="sales-plan-row__name">
                <SalesPlanRowToggle
                    v-if="canExpand"
                    :expanded="node.expanded"
                    @toggle="emit('toggle')"
                />
                <span v-else class="sales-plan-row__spacer" />
                <MvStatusBadge :variant="SALES_PLAN_KIND_VARIANT[node.line.kind]">{{
                    t(`salesPlans.lines.kind.${node.line.kind}`)
                }}</MvStatusBadge>
                <span class="sales-plan-row__label">{{ subjectLabel(node.line) }}</span>
                <span v-if="pinned()" class="sales-plan-row__pinned-note">{{
                    t('salesPlansChain.pinned.hint', { amount: money(pinnedAmount) })
                }}</span>
                <MvButton
                    v-if="editing && node.line.canAddChildren && childKind"
                    variant="ghost"
                    size="sm"
                    @click="emit('open-editor')"
                    >{{ t(`salesPlans.editor.open.${childKind}`) }}</MvButton
                >
                <MvButton
                    v-if="editing && node.line.canAllocate"
                    variant="ghost"
                    size="sm"
                    @click="emit('open-allocation')"
                    >{{ t('salesAllocation.open') }}</MvButton
                >
            </div>
        </td>
        <td class="sales-plan-row__num">
            {{ money(pinned() ? pinnedAmount : node.line.targetAmount) }}
        </td>
        <td class="sales-plan-row__num">
            <MvInput
                v-if="editing && node.line.proposable"
                class="sales-plan-row__field"
                :model-value="shown('proposal')"
                :error="invalid.proposal"
                size="sm"
                inputmode="numeric"
                @update:model-value="typed.proposal = $event"
                @change="commit('proposal')"
            />
            <template v-else-if="node.line.proposalAmount !== null">{{
                money(node.line.proposalAmount)
            }}</template>
            <template v-else>—</template>
            <div v-if="gap() !== null" class="sales-plan-row__gap">
                {{ t('salesPlans.lines.gapNote', { amount: signed(gap() as number) }) }}
            </div>
        </td>
        <td class="sales-plan-row__num">
            <MvInput
                v-if="editing && node.line.editable && !pinned()"
                class="sales-plan-row__field"
                :model-value="shown('amount')"
                :error="invalid.amount"
                size="sm"
                inputmode="numeric"
                @update:model-value="typed.amount = $event"
                @change="commit('amount')"
            />
            <template v-else>{{ money(node.line.amount) }}</template>
            <div v-if="pinned()" class="sales-plan-row__gap">
                {{ t('salesPlansChain.pinned.hint', { amount: money(pinnedAmount) }) }}
            </div>
        </td>
        <td v-if="count" class="sales-plan-row__num">{{ money(totalBase() ?? 0) }}</td>
        <td v-else class="sales-plan-row__num">{{ money(node.line.allocated) }}</td>
        <td v-if="count" class="sales-plan-row__num">
            {{ coverage() ?? '—' }}
            <div v-if="aboveBase()" class="sales-plan-row__warning">
                <MvStatusBadge variant="warning">{{
                    t('salesPlanCount.aboveBase', { base: money(totalBase() ?? 0) })
                }}</MvStatusBadge>
            </div>
        </td>
        <td v-else class="sales-plan-row__num">
            <MvStatusBadge
                v-if="canExpand"
                :variant="remainderVariant(Number(node.line.remainder))"
                >{{ money(node.line.remainder) }}</MvStatusBadge
            >
            <template v-else>—</template>
            <div v-if="Number(node.line.reserve) > 0" class="sales-plan-row__gap">
                {{ t('salesAllocation.reserveColumn') }}: {{ money(node.line.reserve) }}
            </div>
        </td>
    </tr>
</template>

<style scoped>
td {
    padding: 8px 4px;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-row__num {
    text-align: right;
    white-space: nowrap;
}
.sales-plan-row__field {
    min-width: 120px;
}
.sales-plan-row__warning {
    margin-top: 2px;
    white-space: normal;
}
.sales-plan-row__gap {
    margin-top: 2px;
    color: var(--app-text-grey);
    font-size: 11px;
}
.sales-plan-row__subject {
    --indent: 16px;
    --cap: 4;
    min-width: 180px;
    background-image: repeating-linear-gradient(
        90deg,
        var(--app-nav-border-strong) 0 1px,
        transparent 1px var(--indent)
    );
    background-repeat: no-repeat;
    background-position: 10px 0;
    background-size: calc(min(var(--depth), var(--cap)) * var(--indent)) 100%;
}
.sales-plan-row__name {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    padding-left: calc(min(var(--depth), var(--cap)) * var(--indent));
}
.sales-plan-row--parent .sales-plan-row__label {
    font-weight: 700;
    color: var(--app-text-deep);
}
.sales-plan-row__spacer {
    flex: none;
    width: 24px;
    height: 24px;
}
.sales-plan-row__pinned-note {
    display: none;
    flex-basis: 100%;
    color: var(--app-text-grey);
    font-size: 11px;
}
@media (max-width: 800px) {
    .sales-plan-row__pinned-note {
        display: block;
    }
    .sales-plan-row__subject {
        --indent: 12px;
        --cap: 2;
    }
}
</style>
