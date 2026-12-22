<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvStatusBadge,
    type AdvancedDataTableRowClickPayload,
    MvPermissionButton,
} from '@mivend/ui-kit';
import { BLANK_REGISTER_FILTERS } from '../../api/rebateRegister';
import { withEntityOptions } from '../../api/entityFilters';
import { activeTag, formatDate, formatMoney } from '../../i18n/format';
import type { RegisterListState } from '../../composables/useRebateRegisterList';
import { useRegisterTableState } from '../../composables/useRegisterTableState';
import type { RebateAgreementRow } from '../../api/rebateRegister';
import { rebateAgreementLink, newRebateAgreementLink } from '../../utils/relatedDocuments';
import {
    registerGoalView,
    registerLastSettlement,
    registerRateView,
} from '../../utils/rebateRegisterView';
import { REBATE_STATUS_VARIANT } from '../../utils/rebateView';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildAgreementColumns } from './rebateColumns';

const props = defineProps<{
    list: RegisterListState<RebateAgreementRow>;
    administratorId: string;
    defaultSort: { field: string; dir: 'ASC' | 'DESC' };
}>();
const list = props.list;
const { t } = useI18n();
const router = useRouter();

const baseColumns = buildAgreementColumns();
const columns = computed(() => withEntityOptions(baseColumns));
const { tableState, update, captureView, applyView } = useRegisterTableState(
    `rebate-agreements-v2:${props.administratorId}`,
    list,
    baseColumns,
    props.defaultSort,
);

const manageGate = usePermissionGate('ManageRebateAgreement');
const filtersActive = computed(
    () => !!list.filters.value.search || list.filters.value.conditions.length > 0,
);
const emptyText = computed(() =>
    t(filtersActive.value ? 'commercialTerms.rebates.noMatch' : 'commercialTerms.rebates.empty'),
);
const openedWithLink = ['ragsearch', 'ragfilters', 'ragsortField', 'ragpageSize'].some(
    k => k in useRoute().query,
);

const rows = computed(() =>
    list.items.value.map(item => ({
        ...item,
        partner: item.partnerName ?? '',
        partnerTerritory: item.territoryNames ?? '—',
        brand: item.wholeAssortment
            ? t('commercialTerms.rebates.allBrands')
            : (item.brandNames ?? '—'),
        rate: registerRateView(item),
        goal: registerGoalView(item),
        lastSettlement: registerLastSettlement(item),
    })),
);
type Row = (typeof rows.value)[number];

function goalText(goal: NonNullable<Row['goal']>): string {
    return goal.kind === 'money'
        ? formatMoney(goal.minor, goal.currency)
        : new Intl.NumberFormat(activeTag(), { maximumFractionDigits: 3 }).format(goal.quantity);
}

function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = rebateAgreementLink(event.row.uuid);
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey)
        window.open(router.resolve(href).href, '_blank', 'noopener');
    else void router.push(href);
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
        data-key="uuid"
        :row-height-px="56"
        :header-height-px="65"
        :search="{
            filterKey: 'search',
            placeholder: t('commercialTerms.rebates.searchPlaceholder'),
        }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="emptyText"
        data-testid="rebate-agreements-table"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_REGISTER_FILTERS }"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :retry-label="t('common.retry')"
                :title="t('commercialTerms.rebates.loadFailedTitle')"
                :message="t('commercialTerms.rebates.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else-if="!list.loading.value">{{ emptyText }}</template>
        </template>

        <template #toolbar-end>
            <MvPermissionButton
                :allowed="manageGate.allowed.value"
                :reason="manageGate.reason.value"
                native-type="button"
                data-testid="rebate-create"
                @click="router.push(newRebateAgreementLink())"
                >{{ t('commercialTerms.rebates.create.button') }}</MvPermissionButton
            >
            <TableViewsMenu
                views-key="rebate-agreements"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-partner="{ data }">{{ (data as Row).partner || '—' }}</template>
        <template #cell-recipient="{ data }">{{ (data as Row).recipient?.name ?? '—' }}</template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="REBATE_STATUS_VARIANT[(data as Row).status] ?? 'neutral'">{{
                t(`partners.rebate.status.${(data as Row).status}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-periodFrom="{ data }">{{ formatDate((data as Row).periodFrom) }}</template>
        <template #cell-periodTo="{ data }">{{ formatDate((data as Row).periodTo) }}</template>
        <template #cell-settlementInterval="{ data }">{{
            t(`partners.rebate.interval.${(data as Row).settlementInterval}`)
        }}</template>
        <template #cell-rate="{ data }">
            <template v-if="(data as Row).rate">
                {{ t('commercialTerms.rebates.rate', { rate: (data as Row).rate!.ratePercent }) }}
                <template v-if="(data as Row).rate!.step !== null">
                    · {{ t('commercialTerms.rebates.step', { step: (data as Row).rate!.step }) }}
                </template>
            </template>
            <template v-else>{{ t('commercialTerms.rebates.unknown') }}</template>
        </template>
        <template #cell-goal="{ data }">{{
            (data as Row).goal
                ? goalText((data as Row).goal!)
                : t('commercialTerms.rebates.unknown')
        }}</template>
        <template #cell-fulfilment="{ data }">{{
            (data as Row).goalPercent === null
                ? t('commercialTerms.rebates.unknown')
                : `${(data as Row).goalPercent}%`
        }}</template>
        <template #cell-expectedBonus="{ data }">{{
            (data as Row).expectedBonus === null
                ? t('commercialTerms.rebates.unknown')
                : formatMoney((data as Row).expectedBonus!, (data as Row).currency)
        }}</template>
        <template #cell-owner="{ data }">{{ (data as Row).responsibleName || '—' }}</template>
        <template #cell-lastSettlement="{ data }">
            <template v-if="(data as Row).lastSettlement">
                № {{ (data as Row).lastSettlement!.number }} ·
                {{ formatDate((data as Row).lastSettlement!.to) }} ·
                {{ formatMoney((data as Row).lastSettlement!.amount, (data as Row).currency) }}
            </template>
            <template v-else>—</template>
        </template>
    </MvAdvancedDataTable>
</template>
