<script setup lang="ts">
import { computed } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useCreditTermList } from '../../composables/useCreditTermList';
import { BLANK_CREDIT_TERM_FILTERS } from '../../api/creditTermList';
import CreditTermListTable from './CreditTermListTable.vue';
import { toCreditTermRows } from './creditTermRows';

const authStore = useAuthStore();
const list = useCreditTermList();
const rows = computed(() => toCreditTermRows(list.items.value));

function clearFilters(): void {
    list.filters.value = { ...BLANK_CREDIT_TERM_FILTERS };
}
</script>

<template>
    <CreditTermListTable
        :rows="rows"
        :loading="list.loading.value"
        :failed="list.failed.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        :page-size="list.pageSize.value"
        :filters="list.filters.value"
        :sort="list.sort.value"
        :view-counts="list.viewCounts.value"
        :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        @update:filters="list.filters.value = $event"
        @update:sort="list.sort.value = $event"
        @update:page="list.page.value = $event"
        @update:page-size="list.pageSize.value = $event"
        @clear-filters="clearFilters"
        @retry="list.reload"
    />
</template>
