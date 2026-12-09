<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { toExpiringFilter, EXPIRING_FILTER_COLUMNS } from '../../api/contractsExpiring';
import { useExpiringContracts } from '../../composables/useExpiringContracts';
import ExpiringContractsTable from '../contracts/ExpiringContractsTable.vue';
import {
    changeRows,
    criteriaChanged,
    selectAllMatching,
    tickedIds,
    type BulkSelection,
} from './bulkSelection';

const props = defineProps<{ selection: BulkSelection; maxRecords: number }>();
const emit = defineEmits<{ 'update:selection': [selection: BulkSelection] }>();
const { t } = useI18n();
const list = useExpiringContracts('bulk.');
const administratorId = useAuthStore().administrator?.id ?? 'anonymous';

const pageIds = computed(() => list.items.value.map(c => c.id));
const ticked = computed(() => tickedIds(props.selection, pageIds.value));
const total = computed(() => list.totalItems.value);

const criteria = computed<Record<string, unknown>>(() => {
    const filter = toExpiringFilter({
        search: list.search.value,
        conditions: list.conditions.value,
        columns: EXPIRING_FILTER_COLUMNS,
    });
    return filter ? { filter } : {};
});

const pageFullySelected = computed(
    () => pageIds.value.length > 0 && pageIds.value.every(id => props.selection.ids.has(id)),
);
const overCap = computed(() => total.value > props.maxRecords);
const canOfferAll = computed(
    () =>
        !props.selection.matching &&
        pageFullySelected.value &&
        total.value > props.selection.ids.size,
);
const label = computed(() =>
    props.selection.matching
        ? t('bulkOperations.renewContracts.selectedAll', { total: props.selection.matching.total })
        : t('bulkOperations.renewContracts.selectedOf', {
              count: props.selection.ids.size,
              total: total.value,
          }),
);

watch(criteria, value => {
    const next = criteriaChanged(props.selection, value);
    if (next !== props.selection) emit('update:selection', next);
});
</script>

<template>
    <div class="renew-select">
        <MvNotice v-if="selection.notice" variant="warning">{{ selection.notice }}</MvNotice>
        <ExpiringContractsTable
            :list="list"
            :administrator-id="administratorId"
            views-key="bulk-renew-contracts-select"
            url-prefix="bulk."
            :selected-ids="ticked"
            :selection-label="label"
            @update:selected-ids="emit('update:selection', changeRows(selection, $event, pageIds))"
        >
            <template #below-toolbar>
                <MvNotice v-if="overCap" variant="warning">{{
                    t('bulkOperations.activation.overCap', { total, max: maxRecords })
                }}</MvNotice>
            </template>
            <template #selection-actions>
                <button
                    v-if="canOfferAll && !overCap"
                    type="button"
                    class="renew-select__link"
                    @click="emit('update:selection', selectAllMatching(selection, total, criteria))"
                >
                    {{ t('bulkOperations.renewContracts.selectAllRecords', { total }) }}
                </button>
            </template>
        </ExpiringContractsTable>
    </div>
</template>

<style scoped>
.renew-select {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}

.renew-select__link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--el-color-primary);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}
</style>
