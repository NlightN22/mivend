<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import {
    CONTRACT_DEFECT_SORT_FIELDS,
    contractDefectRuleKey,
    fetchContractDefects,
    type ContractDefectItem,
    type ContractDefectRuleItem,
} from '../../api/contractDefects';
import { formatDate } from '../../i18n/format';
import { withEntityOptions } from '../../api/entityFilters';
import { useGapList, type GapSort } from '../../composables/useGapList';
import GapTable from '../territories/GapTable.vue';
import { buildContractDefectColumns, CONTRACT_DEFECT_URL_PREFIX } from './contractDefectColumns';

const props = defineProps<{ administratorId: string; rules: readonly ContractDefectRuleItem[] }>();
const { t } = useI18n();
const baseColumns = buildContractDefectColumns(props.rules);
const columns = computed(() => withEntityOptions(baseColumns));
const defaultSort: GapSort = { field: 'termEnd', dir: 'ASC' };
const list = useGapList<ContractDefectItem>({
    prefix: CONTRACT_DEFECT_URL_PREFIX,
    columns: baseColumns,
    sortFields: CONTRACT_DEFECT_SORT_FIELDS,
    defaultSort,
    fetch: options => fetchContractDefects(options),
});
const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.contractId,
        number: item.number,
        item,
        termEnd: item.validTo ? formatDate(item.validTo) : '—',
        organization: item.organizationName ?? item.organizationId,
        manager: item.managerName ?? '—',
    })),
);
</script>

<template>
    <GapTable
        :state="list"
        :columns="columns"
        :rows="rows"
        :state-key="`partner-contract-defects-v1:${props.administratorId}`"
        :default-sort="defaultSort"
        :empty-message="t('contractDefects.empty')"
        :failed-title="t('partners.defects.loadFailedTitle')"
    >
        <template #cell-number="{ data }">
            <RouterLink
                class="mv-cell-id mv-cell-link"
                :to="`/contracts/${data.item.contractId}`"
                >{{ data.number }}</RouterLink
            >
        </template>
        <template #cell-rule="{ data }">
            <span class="contract-defects__rules">
                <MvStatusBadge v-for="code in data.item.ruleCodes" :key="code" variant="warning">{{
                    t(contractDefectRuleKey(code))
                }}</MvStatusBadge>
            </span>
        </template>
        <template #cell-partner="{ data }">
            <RouterLink
                v-if="data.item.partnerId"
                class="mv-cell-link"
                :to="`/partners/${data.item.partnerId}`"
                >{{ data.item.partnerName }}</RouterLink
            >
            <span v-else>{{ data.item.counterpartyName ?? '—' }}</span>
        </template>
    </GapTable>
</template>

<style scoped>
.contract-defects__rules {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
</style>
