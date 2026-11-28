<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFilterPicker } from '@mivend/ui-kit';
import type { ActivationCandidatesState } from '../../composables/useActivationCandidates';
import { quickValues, withQuickValues } from './activationQuickFilters';

// Branch and Manager quick pickers; they edit the same "is one of" conditions as the Filter builder.
const props = defineProps<{ list: ActivationCandidatesState }>();
const { t } = useI18n();

const conditions = computed(() => props.list.filters.value.conditions);
const branchOptions = computed(() =>
    props.list.branches.value.map(b => ({ value: b.id, label: b.name })),
);
const dirty = computed(() => conditions.value.length > 0 || props.list.filters.value.search !== '');

function setConditions(next: typeof conditions.value): void {
    props.list.filters.value = { ...props.list.filters.value, conditions: next };
}
function reset(): void {
    props.list.filters.value = { ...props.list.filters.value, search: '', conditions: [] };
}
</script>

<template>
    <div class="activation-quick-filters">
        <div class="activation-quick-filters__select">
            <span>{{ t('bulkOperations.activation.branch') }}</span>
            <MvFilterPicker
                :model-value="quickValues(conditions, 'branch')"
                :options="branchOptions"
                nullable
                testid="quick-filter-branch"
                @update:model-value="setConditions(withQuickValues(conditions, 'branch', $event))"
            />
        </div>
        <div class="activation-quick-filters__select">
            <span>{{ t('bulkOperations.activation.manager') }}</span>
            <MvFilterPicker
                :model-value="quickValues(conditions, 'manager')"
                :options="list.managerOptions.value"
                nullable
                testid="quick-filter-manager"
                @update:model-value="setConditions(withQuickValues(conditions, 'manager', $event))"
            />
        </div>
        <MvButton
            v-if="dirty"
            size="sm"
            variant="ghost"
            data-testid="quick-filter-reset"
            @click="reset"
        >
            {{ t('bulkOperations.activation.reset') }}
        </MvButton>
    </div>
</template>

<style scoped>
.activation-quick-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px;
}

.activation-quick-filters__select {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 200px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

@media (max-width: 800px) {
    .activation-quick-filters {
        flex: 1 1 100%;
        min-width: 0;
    }

    .activation-quick-filters__select {
        flex: 1 1 100%;
        min-width: 0;
    }
}
</style>
