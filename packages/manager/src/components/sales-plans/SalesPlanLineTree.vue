<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvScrollFadeOverlay,
    useHorizontalScrollFade,
    MvNotice,
    MvSkeleton,
} from '@mivend/ui-kit';
import SalesPlanAllocationDialog from './SalesPlanAllocationDialog.vue';
import SalesPlanChildrenEditor from './SalesPlanChildrenEditor.vue';
import SalesPlanTreeRow from './SalesPlanTreeRow.vue';
import { useCurrency } from '../../composables/useCurrency';
import { useSalesPlanTree } from '../../composables/useSalesPlanTree';
import type { SalesPlanLine } from '../../api/salesPlans';

const props = defineProps<{
    versionId: string;
    metric: string;
    // The version is a draft and the caller may change it; each line still says if it is editable.
    editing: boolean;
    // A count KPI: numbers of units against the total base, nothing allocated.
    count: boolean;
    weight?: boolean;
    points?: boolean;
    // The amount assigned from the company plan for this KPI; pinned lines show it read-only.
    pinnedAmount?: number | null;
}>();
const emit = defineEmits<{
    'edit-amount': [line: SalesPlanLine, minor: number];
    'edit-proposal': [line: SalesPlanLine, minor: number];
    roots: [lines: SalesPlanLine[]];
}>();

const { t } = useI18n();
const { currencyCode } = useCurrency();
const currencySuffix = computed(() =>
    props.weight ? `, ${t('salesPlanCount.kg')}` : props.count ? '' : `, ${currencyCode.value}`,
);
const tree = useSalesPlanTree(
    () => props.versionId,
    () => props.metric,
);
defineExpose({ reload: tree.reload });

const scrollEl = ref<HTMLElement | null>(null);
const fade = useHorizontalScrollFade(() => scrollEl.value);

const depthStyle = (depth: number): Record<string, number> => ({ '--depth': depth });
const childKindOf = (line: SalesPlanLine): 'partner' | null =>
    line.kind === 'manager' ? 'partner' : null;
const editorLine = ref<SalesPlanLine | null>(null);
async function onEditorSaved(): Promise<void> {
    editorLine.value = null;
    await tree.reload();
}

const allocationLine = ref<SalesPlanLine | null>(null);
async function onAllocated(): Promise<void> {
    allocationLine.value = null;
    await tree.reload();
}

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
        :retry-label="t('common.retry')"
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
                            {{ t('salesPlans.lines.proposal') }}{{ currencySuffix }}
                        </th>
                        <th class="sales-plan-tree__num">
                            {{ t('salesPlans.lines.amount') }}{{ currencySuffix }}
                        </th>
                        <th class="sales-plan-tree__num">
                            {{
                                t(
                                    count
                                        ? points
                                            ? 'salesPlanCount.totalBasePoints'
                                            : 'salesPlanCount.totalBase'
                                        : 'salesPlans.lines.allocated',
                                )
                            }}
                        </th>
                        <th class="sales-plan-tree__num">
                            {{
                                t(count ? 'salesPlanCount.coverage' : 'salesPlans.lines.remainder')
                            }}
                        </th>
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
                        <SalesPlanTreeRow
                            v-else
                            :node="row.node"
                            :editing="editing"
                            :count="count"
                            :weight="weight"
                            :pinned-amount="pinnedAmount ?? null"
                            @toggle="tree.toggle(row.node.line.id)"
                            @edit-amount="emit('edit-amount', row.node.line, $event)"
                            @edit-proposal="emit('edit-proposal', row.node.line, $event)"
                            @open-editor="editorLine = row.node.line"
                            @open-allocation="allocationLine = row.node.line"
                        />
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
    <SalesPlanAllocationDialog
        v-if="allocationLine"
        :version-id="versionId"
        :parent="allocationLine"
        :weight="weight"
        @close="allocationLine = null"
        @saved="onAllocated"
    />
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
.sales-plan-tree td {
    padding: 8px 6px;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-tree__num {
    text-align: right !important;
    white-space: nowrap;
}
.sales-plan-tree__subject {
    --indent: 16px;
    --cap: 4;
    min-width: 180px;
}
@media (max-width: 800px) {
    .sales-plan-tree__subject {
        --indent: 12px;
        --cap: 2;
    }
}
</style>
