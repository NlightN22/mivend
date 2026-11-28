<script setup lang="ts">
import { computed } from 'vue';
import { MvFilterBuilder } from '@mivend/ui-kit';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { ManagerOption } from '../../api/orders';
import { journalPageColumns } from './journalPageColumns';

const props = defineProps<{ managers: ManagerOption[] }>();
const conditions = defineModel<FilterCondition[]>({ required: true });
const columns = computed(() => journalPageColumns(props.managers));
</script>

<template>
    <MvFilterBuilder v-model="conditions" :columns="columns" data-testid="change-journal-filters" />
</template>
