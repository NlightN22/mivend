<script setup lang="ts">
import { useTaxIdDefects } from '../../composables/useTaxIdDefects';
import TaxIdDefectsTable from './TaxIdDefectsTable.vue';

defineProps<{ administratorId: string }>();
const list = useTaxIdDefects();
</script>

<template>
    <TaxIdDefectsTable :list="list" :administrator-id="administratorId" />
</template>
