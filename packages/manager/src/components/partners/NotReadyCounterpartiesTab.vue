<script setup lang="ts">
import { useNotReadyCounterparties } from '../../composables/useNotReadyCounterparties';
import NotReadyCounterpartiesTable from './NotReadyCounterpartiesTable.vue';

defineProps<{ administratorId: string }>();
const list = useNotReadyCounterparties();
</script>

<template>
    <NotReadyCounterpartiesTable :list="list" :administrator-id="administratorId" />
</template>
