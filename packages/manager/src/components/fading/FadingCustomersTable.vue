<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvFilterChips,
    MvStatusBadge,
    type FilterChip,
} from '@mivend/ui-kit';
import { FADING_STATE_VARIANT, FADING_STATES, FADING_VIEWS } from '../../api/fadingCustomers';
import { withEntityOptions } from '../../api/entityFilters';
import { useCardTabTable } from '../../composables/useCardTabTable';
import { useCurrency } from '../../composables/useCurrency';
import type { FadingListState } from '../../composables/useFadingList';
import { formatDate } from '../../i18n/format';
import { useCounterpartyPartners } from '../../composables/useCounterpartyPartners';
import PartnerNameLink from '../partners/PartnerNameLink.vue';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildFadingColumns } from './fadingColumns';

const props = defineProps<{ state: FadingListState; administratorId: string }>();
const { list, counts, outcome } = props.state;
const { t, n } = useI18n();
const { formatMinorExact } = useCurrency();
const baseColumns = buildFadingColumns();
const columns = computed(() => withEntityOptions(baseColumns));
const viewsKey = 'fading-customers';
const { tableState, captureView, applyView, openedWithLink } = useCardTabTable({
    storageKey: `${viewsKey}:${props.administratorId}`,
    columns: baseColumns,
    list,
    urlPrefix: 'fc',
    defaultSort: { field: 'gapsSinceLast', dir: 'DESC' },
});

const chips = computed<FilterChip[]>(() =>
    FADING_VIEWS.map(key => ({
        key,
        label: t(`fadingCustomers.views.${key}`),
        variant: key === 'all' ? undefined : FADING_STATE_VARIANT[key],
        count: counts.value
            ? key === 'all'
                ? FADING_STATES.reduce((sum, state) => sum + counts.value![state], 0)
                : counts.value[key]
            : undefined,
        countLoading: list.loading.value && !counts.value,
    })),
);

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.counterpartyId ?? item.counterpartyName,
        customer: item.counterpartyName,
        territory: item.territoryNames.join(', ') || '—',
        assignee: item.responsibleNames.join(', ') || '—',
        lastShipment: item.lastShipmentDate ? formatDate(item.lastShipmentDate) : '—',
        daysSince: n(item.daysSinceLast),
        cycle:
            item.cycleDays === null
                ? '—'
                : `${n(item.cycleDays, { maximumFractionDigits: 0 })} · ${t(`fadingCustomers.cycleBasis.${item.cycleBasis ?? 'OWN'}`)}`,
        shipmentDays: n(item.shipmentDays),
        amount: formatMinorExact(item.amount),
        item,
    })),
);
type Row = (typeof rows.value)[number];
const partners = useCounterpartyPartners(() =>
    list.items.value.flatMap(item => item.counterpartyId ?? []),
);

function clear(): void {
    list.search.value = '';
    list.conditions.value = [];
    list.view.value = 'all';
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
        :search="{ filterKey: 'search', placeholder: t('fadingCustomers.searchCustomer') }"
        :conditions="list.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('fadingCustomers.noCustomers')"
        @update:conditions="list.conditions.value = $event"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="clear"
    >
        <template #toolbar-start>
            <MvFilterChips
                :chips="chips"
                :active="list.view.value"
                @select="list.view.value = $event"
            />
        </template>
        <template #cell-customer="{ data }">
            <PartnerNameLink
                :name="(data as Row).customer"
                :partner="partners.get((data as Row).item.counterpartyId ?? '')"
            />
        </template>
        <template #cell-state="{ data }">
            <MvStatusBadge :variant="FADING_STATE_VARIANT[(data as Row).item.state]">{{
                t(`fadingCustomers.state.${(data as Row).item.state}`)
            }}</MvStatusBadge>
        </template>
        <template #empty>
            <MvErrorState
                v-if="list.failed.value && outcome === 'OK'"
                :title="t('fadingCustomers.failedTitle')"
                :message="t('fadingCustomers.failedMessage')"
                :retry-label="t('common.retry')"
                @retry="list.reload"
            />
            <template v-else>{{
                list.loading.value ? '' : t('fadingCustomers.noCustomers')
            }}</template>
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
