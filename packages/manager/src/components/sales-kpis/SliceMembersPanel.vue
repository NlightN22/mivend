<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvInput,
    MvNotice,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableColumn,
    type StatusBadgeVariant,
    MvEntityActionButton,
} from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { formatMonth } from '../../utils/salesMonths';
import { memberState, type MemberState } from '../../utils/sliceMembers';
import type { SliceSetCard } from '../../composables/useSliceSetCard';
import type { SliceMember } from '../../api/salesSlices';
import GroupName from '../pickers/GroupName.vue';
import SliceMemberEndModal from './SliceMemberEndModal.vue';

const props = defineProps<{ card: SliceSetCard; editable: boolean }>();

const { t } = useI18n();
const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`salesKpis.members.columns.${field}`);
const COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'name',
        get header() {
            return col('name');
        },
        width: 240,
        priority: 10,
        minWidth: 150,
        required: true,
        filterConfig: NOT_FILTERED,
        mobile: { primary: true },
    },
    {
        field: 'subjectId',
        get header() {
            return col('subjectId');
        },
        width: 180,
        priority: 2,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
        mobile: { hidden: true },
    },
    {
        field: 'from',
        get header() {
            return col('from');
        },
        width: 120,
        priority: 8,
        minWidth: 100,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'to',
        get header() {
            return col('to');
        },
        width: 120,
        priority: 7,
        minWidth: 100,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'state',
        get header() {
            return col('state');
        },
        width: 130,
        priority: 9,
        minWidth: 110,
        filterConfig: NOT_FILTERED,
        mobile: { badge: true },
    },
    {
        field: 'actions',
        header: '',
        width: 170,
        priority: 6,
        minWidth: 140,
        align: 'end',
        filterConfig: NOT_FILTERED,
    },
];

const VARIANT: Record<MemberState, StatusBadgeVariant> = {
    active: 'success',
    ended: 'neutral',
    notStarted: 'info',
};
const now = new Date().toISOString();
type Row = {
    id: string;
    name: string;
    subjectId: string;
    from: string;
    to: string;
    state: MemberState;
    member: SliceMember;
};
const rows = computed<Row[]>(() =>
    props.card.members.value.map(member => ({
        id: member.id,
        name: member.subjectName ?? member.subjectId,
        subjectId: member.subjectId,
        from: formatMonth(member.validFrom),
        to: member.validTo ? formatMonth(member.validTo) : t('salesKpis.members.open'),
        state: memberState(member, now),
        member,
    })),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    'slice-members-v1',
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: ['subjectId'],
        sort: [],
        filters: { search: props.card.search.value },
        pageSize: props.card.pageSize.value,
    },
    {
        columns: COLUMNS,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
watch(
    () => tableState.value.filters.search,
    value => {
        if (value !== props.card.search.value) props.card.search.value = value;
    },
);
watch(
    () => tableState.value.pageSize,
    size => {
        props.card.pageSize.value = size;
    },
);

const ending = ref<SliceMember | null>(null);
const saving = ref(false);
async function confirmEnd(month: string): Promise<void> {
    if (!ending.value) return;
    saving.value = true;
    const ok = await props.card.endMember(ending.value, month);
    saving.value = false;
    if (ok) ending.value = null;
}
</script>

<template>
    <MvNotice v-if="card.actionFailed.value" variant="warning">{{
        t('salesKpis.members.actionFailed')
    }}</MvNotice>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="COLUMNS"
        :rows="rows"
        :loading="card.membersLoading.value"
        :total-items="card.membersTotal.value"
        :page="card.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="56"
        :search="{ filterKey: 'search', placeholder: t('salesKpis.members.searchPlaceholder') }"
        :default-filters="{ search: '' }"
        :empty-message="t('salesKpis.members.empty')"
        @update:page="card.page.value = $event"
        @reset-page="card.page.value = 1"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="card.membersFailed.value"
                :title="t('salesKpis.members.loadFailedTitle')"
                :message="t('salesKpis.members.loadFailedMessage')"
                @retry="card.reloadMembers"
            />
            <template v-else>{{
                card.membersLoading.value
                    ? ''
                    : card.asOfMonth.value
                      ? t('salesKpis.members.emptyAsOf')
                      : t('salesKpis.members.empty')
            }}</template>
        </template>
        <template #toolbar-start>
            <label class="members-asof">
                <span>{{ t('salesKpis.members.asOf') }}</span>
                <MvInput v-model="card.asOfMonth.value" type="month" size="sm" />
            </label>
            <MvButton
                v-if="card.asOfMonth.value"
                variant="ghost"
                size="sm"
                @click="card.asOfMonth.value = ''"
                >{{ t('salesKpis.members.asOfAll') }}</MvButton
            >
        </template>
        <template #cell-name="{ data }">
            <GroupName
                :name="(data as Row).name"
                :path="(data as Row).member.subjectPath"
                :depth="(data as Row).member.subjectDepth"
            />
        </template>
        <template #cell-state="{ data }">
            <MvStatusBadge :variant="VARIANT[(data as Row).state]">{{
                t(`salesKpis.members.state.${(data as Row).state}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-actions="{ data }">
            <template v-if="editable">
                <MvButton
                    v-if="(data as Row).state === 'active'"
                    variant="secondary"
                    size="sm"
                    @click="ending = (data as Row).member"
                    >{{ t('salesKpis.members.end.open') }}</MvButton
                >
                <MvEntityActionButton
                    v-if="(data as Row).state === 'notStarted'"
                    size="sm"
                    @click="card.removeMember((data as Row).member)"
                    action="remove"
                    :label="t('salesKpis.members.remove')"
                />
            </template>
        </template>
    </MvAdvancedDataTable>
    <SliceMemberEndModal
        v-if="ending"
        :member="ending"
        :saving="saving"
        @close="ending = null"
        @confirm="confirmEnd"
    />
</template>

<style scoped>
.members-asof {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
