<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvFilterChips,
    MvStatusBadge,
    type AdvancedDataTableRowClickPayload,
    type FilterChip,
} from '@mivend/ui-kit';
import {
    PLAN_STATE_VARIANT,
    PLAN_STATE_VIEWS,
    type CoverageType,
    type PlanStateView,
} from '../../api/planCoverage';
import { withEntityOptions } from '../../api/entityFilters';
import type { PlanCoverageState } from '../../composables/usePlanCoverage';
import { useCardTabTable } from '../../composables/useCardTabTable';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildPlanStateColumns, outsideField } from './planCoverageColumns';

const props = defineProps<{
    type: CoverageType;
    state: PlanCoverageState;
    administratorId: string;
}>();
const list = props.state.states;
const view = props.state.view;
const { t, n } = useI18n();
const router = useRouter();

const baseColumns = buildPlanStateColumns(props.type);
const columns = computed(() => withEntityOptions(baseColumns));
const viewsKey = `plan-states-${props.type}`;
const { tableState, captureView, applyView, openedWithLink } = useCardTabTable({
    storageKey: `${viewsKey}:${props.administratorId}`,
    columns: baseColumns,
    list,
    urlPrefix: 'ps',
    defaultSort: { field: outsideField(props.type), dir: 'DESC' },
});

const chips = computed<FilterChip[]>(() =>
    PLAN_STATE_VIEWS.map(key => ({
        key,
        label: t(`planCoverage.views.${key}`),
        count: props.state.counts.value?.[key],
        countLoading: !props.state.counts.value && !props.state.summaryFailed.value,
    })),
);

const rows = computed(() =>
    list.items.value.map(item => ({
        ...item,
        id: item.territoryId,
        territory: item.territoryName,
        channel: item.channelName,
        staffing: item.assignee,
    })),
);
type Row = (typeof rows.value)[number];

const open = (event: AdvancedDataTableRowClickPayload<Row>): void =>
    void router.push(`/territories/${event.row.territoryId}`);

function clear(): void {
    list.search.value = '';
    list.conditions.value = [];
    view.value = 'all';
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="list.loading.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('planCoverage.searchTerritory') }"
        :conditions="list.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('planCoverage.noTerritories')"
        @update:conditions="list.conditions.value = $event"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="clear"
        @row-click="open"
    >
        <template #toolbar-start>
            <MvFilterChips :chips="chips" :active="view" @select="view = $event as PlanStateView" />
        </template>
        <template #cell-territory="{ data }">
            <RouterLink
                class="mv-cell-id mv-cell-link"
                :to="`/territories/${(data as Row).territoryId}`"
                @click.stop
                >{{ (data as Row).territory }}</RouterLink
            >
        </template>
        <template #cell-planState="{ data }">
            <MvStatusBadge :variant="PLAN_STATE_VARIANT[(data as Row).planState as 'planned']">{{
                t(`planCoverage.state.${(data as Row).planState}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-staffing="{ data }">
            {{ t(`planCoverage.assignee.${(data as Row).assignee}`) }}
        </template>
        <template #[`cell-${outsideField(type)}`]="{ data }">
            {{
                (data as Row)[outsideField(type)] === null
                    ? '—'
                    : n((data as Row)[outsideField(type)] as number)
            }}
        </template>
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('planCoverage.failedTitle')"
                :message="t('planCoverage.failedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('planCoverage.noMatch') }}</template>
        </template>
        <template #toolbar-end>
            <TableViewsMenu
                :views-key="viewsKey"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>
    </MvAdvancedDataTable>
</template>
