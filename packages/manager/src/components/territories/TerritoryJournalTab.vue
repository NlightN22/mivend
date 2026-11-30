<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { fetchManagerOptions, type ManagerOption } from '../../api/orders';
import EntityChangeJournalTable from '../change-journal/EntityChangeJournalTable.vue';

defineProps<{ territoryId: string }>();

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
    />
</template>
