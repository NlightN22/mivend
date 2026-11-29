<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-vue';
import {
    MvButton,
    MvErrorState,
    MvInput,
    MvScrollFadeOverlay,
    useHorizontalScrollFade,
    MvNotice,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import SalesPlanChildrenEditor from './SalesPlanChildrenEditor.vue';
import { useCurrency } from '../../composables/useCurrency';
import { useSalesPlanTree } from '../../composables/useSalesPlanTree';
import {
    parseMajorToMinor,
    minorToInputText,
    proposalGap,
    remainderVariant,
} from '../../utils/salesPlanAmounts';
import { SALES_PLAN_KIND_VARIANT, type SalesPlanLine } from '../../api/salesPlans';

const props = defineProps<{
    versionId: string;
    metric: string;
    // The version is a draft and the caller may change it; each line still says if it is editable.
    editing: boolean;
}>();
const emit = defineEmits<{
    'edit-amount': [line: SalesPlanLine, minor: number];
    'edit-proposal': [line: SalesPlanLine, minor: number];
    roots: [lines: SalesPlanLine[]];
}>();

const { t } = useI18n();
const { formatMinorExact, currencyCode } = useCurrency();
const tree = useSalesPlanTree(
    () => props.versionId,
    () => props.metric,
);
defineExpose({ reload: tree.reload });

const scrollEl = ref<HTMLElement | null>(null);
const fade = useHorizontalScrollFade(() => scrollEl.value);

const signed = (value: number | null): string =>
    value === null ? '' : `${value > 0 ? '+' : ''}${formatMinorExact(value)}`;
const money = (value: unknown): string => formatMinorExact(Number(value));
const gapOf = (line: SalesPlanLine): number | null =>
    proposalGap(
        line.proposalAmount === null ? null : Number(line.proposalAmount),
        Number(line.amount),
    );

const drafts = ref<Record<string, string>>({});
const invalid = ref<Record<string, boolean>>({});
const key = (line: SalesPlanLine, field: 'amount' | 'proposal'): string => `${line.id}:${field}`;
// A line nobody proposed for shows an empty box, never a 0 that reads as a real proposal.
const shown = (line: SalesPlanLine, field: 'amount' | 'proposal'): string => {
    const typed = drafts.value[key(line, field)];
    if (typed !== undefined) return typed;
    const stored = field === 'amount' ? line.amount : line.proposalAmount;
    return stored === null ? '' : minorToInputText(Number(stored));
};

function commit(line: SalesPlanLine, field: 'amount' | 'proposal'): void {
    const k = key(line, field);
    const text = drafts.value[k];
    if (text === undefined || text.trim() === '') return;
    const minor = parseMajorToMinor(text);
    invalid.value = { ...invalid.value, [k]: minor === null };
    if (minor === null) return;
    delete drafts.value[k];
    if (field === 'amount') emit('edit-amount', line, minor);
    else emit('edit-proposal', line, minor);
}

const depthStyle = (depth: number): Record<string, number> => ({ '--depth': depth });
// Managers add customers under their line, customers get brands; heads and above set amounts only.
const childKindOf = (line: SalesPlanLine): 'customer' | 'brand' | null =>
    line.kind === 'manager' ? 'customer' : line.kind === 'customer' ? 'brand' : null;
const editorLine = ref<SalesPlanLine | null>(null);
async function onEditorSaved(): Promise<void> {
    editorLine.value = null;
    await tree.reload();
}

const canExpand = (line: SalesPlanLine): boolean => line.kind !== 'brand';
const rows = computed(() => tree.rows.value);
const rowsOf = (): SalesPlanLine[] =>
    rows.value.filter(r => r.node.depth === 0 && !r.more).map(r => r.node.line);
watch(
    () =>
        rowsOf()
            .map(l => l.id)
            .join(','),
    () => emit('roots', rowsOf()),
);

watch(
    () => [props.versionId, props.metric],
    () => void tree.reload(),
    { immediate: true },
);
</script>

<template>
    <MvErrorState
        v-if="tree.failed.value"
        :title="t('salesPlans.lines.loadFailedTitle')"
        :message="t('salesPlans.lines.loadFailedMessage')"
        @retry="tree.reload"
    />
    <MvSkeleton v-else-if="tree.loading.value && !rows.length" />
    <MvNotice v-else-if="!rows.length" variant="info">{{ t('salesPlans.lines.empty') }}</MvNotice>
    <div v-else class="sales-plan-tree__host">
        <div ref="scrollEl" class="sales-plan-tree__scroll">
            <table class="sales-plan-tree">
                <thead>
                    <tr>
                        <th>{{ t('salesPlans.lines.subject') }}</th>
                        <th class="sales-plan-tree__num">{{ t('salesPlans.lines.target') }}</th>
                        <th class="sales-plan-tree__num">
                            {{ t('salesPlans.lines.proposal') }}, {{ currencyCode }}
                        </th>
                        <th class="sales-plan-tree__num">
                            {{ t('salesPlans.lines.amount') }}, {{ currencyCode }}
                        </th>
                        <th class="sales-plan-tree__num">{{ t('salesPlans.lines.allocated') }}</th>
                        <th class="sales-plan-tree__num">{{ t('salesPlans.lines.remainder') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <template v-for="row in rows" :key="`${row.node.line.id}:${row.more}`">
                        <tr v-if="row.more">
                            <td
                                colspan="6"
                                class="sales-plan-tree__subject"
                                :style="depthStyle(row.node.depth + 1)"
                            >
                                <span
                                    v-if="row.node.moreFailed"
                                    class="sales-plan-tree__more-error"
                                    >{{ t('salesPlans.lines.loadMoreFailed') }}</span
                                >
                                <MvButton
                                    variant="ghost"
                                    :loading="row.node.loading"
                                    @click="tree.loadMore(row.node.line.id || null)"
                                    >{{
                                        row.node.moreFailed
                                            ? t('salesPlans.lines.retry')
                                            : t('salesPlans.lines.loadMore')
                                    }}</MvButton
                                >
                            </td>
                        </tr>
                        <tr
                            v-else
                            :class="{ 'sales-plan-tree__row--parent': canExpand(row.node.line) }"
                        >
                            <td
                                class="sales-plan-tree__subject"
                                :style="depthStyle(row.node.depth)"
                            >
                                <div class="sales-plan-tree__name">
                                    <button
                                        v-if="canExpand(row.node.line)"
                                        type="button"
                                        class="sales-plan-tree__toggle"
                                        :aria-expanded="row.node.expanded"
                                        :aria-label="t('salesPlans.lines.toggle')"
                                        @click="tree.toggle(row.node.line.id)"
                                    >
                                        <IconChevronDown v-if="row.node.expanded" :size="16" />
                                        <IconChevronRight v-else :size="16" />
                                    </button>
                                    <span v-else class="sales-plan-tree__spacer" />
                                    <MvStatusBadge
                                        :variant="SALES_PLAN_KIND_VARIANT[row.node.line.kind]"
                                        >{{
                                            t(`salesPlans.lines.kind.${row.node.line.kind}`)
                                        }}</MvStatusBadge
                                    >
                                    <span class="sales-plan-tree__label">{{
                                        row.node.line.subjectName ?? row.node.line.subjectId
                                    }}</span>
                                </div>
                            </td>
                            <td class="sales-plan-tree__num">
                                {{ money(row.node.line.targetAmount) }}
                            </td>
                            <td class="sales-plan-tree__num">
                                <MvInput
                                    class="sales-plan-tree__field"
                                    v-if="editing && row.node.line.proposable"
                                    :model-value="shown(row.node.line, 'proposal')"
                                    :error="invalid[key(row.node.line, 'proposal')]"
                                    size="sm"
                                    inputmode="numeric"
                                    @update:model-value="
                                        drafts[key(row.node.line, 'proposal')] = $event
                                    "
                                    @change="commit(row.node.line, 'proposal')"
                                />
                                <template v-else-if="row.node.line.proposalAmount !== null">{{
                                    money(row.node.line.proposalAmount)
                                }}</template>
                                <template v-else>—</template>
                                <div
                                    v-if="gapOf(row.node.line) !== null"
                                    class="sales-plan-tree__gap"
                                >
                                    {{
                                        t('salesPlans.lines.gapNote', {
                                            amount: signed(gapOf(row.node.line)),
                                        })
                                    }}
                                </div>
                            </td>
                            <td class="sales-plan-tree__num">
                                <MvInput
                                    class="sales-plan-tree__field"
                                    v-if="editing && row.node.line.editable"
                                    :model-value="shown(row.node.line, 'amount')"
                                    :error="invalid[key(row.node.line, 'amount')]"
                                    size="sm"
                                    inputmode="numeric"
                                    @update:model-value="
                                        drafts[key(row.node.line, 'amount')] = $event
                                    "
                                    @change="commit(row.node.line, 'amount')"
                                />
                                <template v-else>{{ money(row.node.line.amount) }}</template>
                            </td>
                            <td class="sales-plan-tree__num">
                                {{ money(row.node.line.allocated) }}
                            </td>
                            <td class="sales-plan-tree__num">
                                <MvStatusBadge
                                    v-if="canExpand(row.node.line)"
                                    :variant="remainderVariant(Number(row.node.line.remainder))"
                                    >{{ money(row.node.line.remainder) }}</MvStatusBadge
                                >
                                <template v-else>—</template>
                            </td>
                        </tr>
                    </template>
                </tbody>
            </table>
        </div>
        <MvScrollFadeOverlay
            :can-scroll-left="fade.canScrollLeft.value"
            :can-scroll-right="fade.canScrollRight.value"
            @scroll-left="fade.scrollBy(-1)"
            @scroll-right="fade.scrollBy(1)"
        />
    </div>
    <SalesPlanChildrenEditor
        v-if="editorLine && childKindOf(editorLine)"
        :version-id="versionId"
        :metric="metric"
        :parent="editorLine"
        :child-kind="childKindOf(editorLine)!"
        @close="editorLine = null"
        @saved="onEditorSaved"
    />
</template>

<style scoped>
.sales-plan-tree__host {
    position: relative;
}
.sales-plan-tree__gap {
    margin-top: 2px;
    color: var(--app-text-grey);
    font-size: 11px;
}
.sales-plan-tree__more-error {
    margin-right: 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
.sales-plan-tree__scroll {
    overflow-x: auto;
}
.sales-plan-tree {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    color: var(--app-text-body2);
}
.sales-plan-tree th {
    padding: 8px 6px;
    text-align: left;
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: 600;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-tree__field {
    min-width: 130px;
}
.sales-plan-tree td {
    padding: 8px 6px;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-tree__num {
    text-align: right !important;
    white-space: nowrap;
}
.sales-plan-tree__subject {
    --indent: 20px;
    --cap: 4;
    min-width: 210px;
    background-image: repeating-linear-gradient(
        90deg,
        var(--app-nav-border-strong) 0 1px,
        transparent 1px var(--indent)
    );
    background-repeat: no-repeat;
    background-position: 10px 0;
    background-size: calc(min(var(--depth), var(--cap)) * var(--indent)) 100%;
}
.sales-plan-tree__name {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-left: calc(min(var(--depth), var(--cap)) * var(--indent));
}
.sales-plan-tree__row--parent .sales-plan-tree__label {
    font-weight: 700;
    color: var(--app-text-deep);
}
.sales-plan-tree__toggle,
.sales-plan-tree__spacer {
    flex: none;
    width: 24px;
    height: 24px;
}
.sales-plan-tree__toggle {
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
    .sales-plan-tree__subject {
        --indent: 12px;
        --cap: 2;
    }
}
</style>
