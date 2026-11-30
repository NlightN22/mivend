<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { fetchManagerOptions, type ManagerOption } from '../../api/orders';
import { fetchTerritoryJournal } from '../../api/territories';
import type { JournalFetcher } from '../../composables/useEntityJournalList';
import EntityChangeJournalTable from '../change-journal/EntityChangeJournalTable.vue';

const props = defineProps<{ territoryId: string }>();
const fetcher: JournalFetcher = (page, filter) =>
    fetchTerritoryJournal(props.territoryId, page, filter);

const managers = ref<ManagerOption[]>([]);
onMounted(async () => {
    try {
        managers.value = await fetchManagerOptions();
    } catch (e) {
        console.warn('[territories] could not load the managers for the journal:', e);
    }
});
</script>

<template>
    <EntityChangeJournalTable
        entity-type="Territory"
        :entity-id="territoryId"
        :managers="managers"
        url-prefix="territoryJournal."
        :fetcher="fetcher"
    />
</template>
