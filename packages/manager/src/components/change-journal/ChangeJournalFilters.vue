<script setup lang="ts">
import { computed } from 'vue';
import { MvFilterBuilder } from '@mivend/ui-kit';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { withEntityColumnOptions } from '../../api/entityFilters';
import { journalPageColumns } from './journalPageColumns';

const conditions = defineModel<FilterCondition[]>({ required: true });
const columns = computed(() => withEntityColumnOptions(journalPageColumns()));
</script>

<template>
    <MvFilterBuilder v-model="conditions" :columns="columns" data-testid="change-journal-filters" />
</template>
