<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-vue';
import { MvButton, MvInput, MvStatusBadge } from '@mivend/ui-kit';
import { useCurrency } from '../../composables/useCurrency';
import {
    minorToInputText,
    parseMajorToMinor,
    proposalGap,
    remainderVariant,
} from '../../utils/salesPlanAmounts';
import { SALES_PLAN_KIND_VARIANT, type SalesPlanLine } from '../../api/salesPlans';

export interface TreeRowNode {
    line: SalesPlanLine;
    depth: number;
    expanded: boolean;
}

const props = defineProps<{ node: TreeRowNode; editing: boolean }>();
const emit = defineEmits<{
    toggle: [];
    'edit-amount': [minor: number];
    'edit-proposal': [minor: number];
    'open-editor': [];
}>();

const { t } = useI18n();
const { formatMinorExact } = useCurrency();

const money = (value: unknown): string => formatMinorExact(Number(value));
const gap = (): number | null =>
    proposalGap(
        props.node.line.proposalAmount === null ? null : Number(props.node.line.proposalAmount),
        Number(props.node.line.amount),
    );
const signed = (value: number): string => `${value > 0 ? '+' : ''}${formatMinorExact(value)}`;

const canExpand = props.node.line.kind !== 'brand';
// Managers add customers under their line, customers get brands; heads and above set amounts only.
const childKind =
    props.node.line.kind === 'manager'
        ? 'customer'
        : props.node.line.kind === 'customer'
          ? 'brand'
          : null;

type Field = 'amount' | 'proposal';
const typed = ref<Record<Field, string | undefined>>({ amount: undefined, proposal: undefined });
const invalid = ref<Record<Field, boolean>>({ amount: false, proposal: false });
// A line nobody proposed for shows an empty box, never a 0 that reads as a real proposal.
function shown(field: Field): string {
    if (typed.value[field] !== undefined) return typed.value[field] as string;
    const stored = field === 'amount' ? props.node.line.amount : props.node.line.proposalAmount;
    return stored === null ? '' : minorToInputText(Number(stored));
}
function commit(field: Field): void {
    const text = typed.value[field];
    if (text === undefined || text.trim() === '') return;
    const minor = parseMajorToMinor(text);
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
                <button
                    v-if="canExpand"
                    type="button"
                    class="sales-plan-row__toggle"
                    :aria-expanded="node.expanded"
                    :aria-label="t('salesPlans.lines.toggle')"
                    @click="emit('toggle')"
                >
                    <IconChevronDown v-if="node.expanded" :size="16" />
                    <IconChevronRight v-else :size="16" />
                </button>
                <span v-else class="sales-plan-row__spacer" />
                <MvStatusBadge :variant="SALES_PLAN_KIND_VARIANT[node.line.kind]">{{
                    t(`salesPlans.lines.kind.${node.line.kind}`)
                }}</MvStatusBadge>
                <span class="sales-plan-row__label">{{
                    node.line.subjectName ?? node.line.subjectId
                }}</span>
                <MvButton
                    v-if="editing && node.line.canAddChildren && childKind"
                    variant="ghost"
                    size="sm"
                    @click="emit('open-editor')"
                    >{{ t(`salesPlans.editor.open.${childKind}`) }}</MvButton
                >
            </div>
        </td>
        <td class="sales-plan-row__num">{{ money(node.line.targetAmount) }}</td>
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
                v-if="editing && node.line.editable"
                class="sales-plan-row__field"
                :model-value="shown('amount')"
                :error="invalid.amount"
                size="sm"
                inputmode="numeric"
                @update:model-value="typed.amount = $event"
                @change="commit('amount')"
            />
            <template v-else>{{ money(node.line.amount) }}</template>
        </td>
        <td class="sales-plan-row__num">{{ money(node.line.allocated) }}</td>
        <td class="sales-plan-row__num">
            <MvStatusBadge
                v-if="canExpand"
                :variant="remainderVariant(Number(node.line.remainder))"
                >{{ money(node.line.remainder) }}</MvStatusBadge
            >
            <template v-else>—</template>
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
.sales-plan-row__toggle,
.sales-plan-row__spacer {
    flex: none;
    width: 24px;
    height: 24px;
}
.sales-plan-row__toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--app-nav-border-strong);
    border-radius: 6px;
    background: var(--app-surface);
    color: var(--app-text-body2);
    cursor: pointer;
}
@media (max-width: 800px) {
    .sales-plan-row__subject {
        --indent: 12px;
        --cap: 2;
    }
}
</style>
