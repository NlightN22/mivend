<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvInput } from '@mivend/ui-kit';
import type { RangeOption } from '../../api/territoryProduct';
import { useDebouncedSearch } from '../../composables/useDebouncedSearch';
import GroupName from '../pickers/GroupName.vue';
import RangeChips from './RangeChips.vue';

const props = defineProps<{
    modelValue: string[];
    names: Record<string, string>;
    search: (term: string) => Promise<RangeOption[]>;
    placeholder: string;
}>();
const emit = defineEmits<{
    'update:modelValue': [value: string[]];
    found: [options: RangeOption[]];
}>();
const { t } = useI18n();

const lookup = useDebouncedSearch<RangeOption[]>(async term => {
    const found = await props.search(term);
    emit('found', found);
    return found;
}, []);

const chosen = computed(() =>
    props.modelValue.map(id => ({ id, label: props.names[id] ?? `#${id}` })),
);
const results = computed(() => lookup.results.value.filter(o => !props.modelValue.includes(o.id)));
const add = (id: string): void => emit('update:modelValue', [...props.modelValue, id]);
const remove = (id: string): void =>
    emit(
        'update:modelValue',
        props.modelValue.filter(v => v !== id),
    );
</script>

<template>
    <div class="range-picker">
        <RangeChips :items="chosen" @remove="remove" />
        <MvInput v-model="lookup.term.value" :placeholder="placeholder" />
        <ul v-if="results.length" class="range-picker__results">
            <li v-for="item in results" :key="item.id">
                <button type="button" class="range-picker__option" @click="add(item.id)">
                    <template v-if="item.path !== undefined">
                        +
                        <GroupName
                            :name="item.name ?? item.label"
                            :path="item.path"
                            :depth="item.depth"
                        />
                    </template>
                    <template v-else>+ {{ item.label }}</template>
                </button>
            </li>
        </ul>
        <p
            v-else-if="lookup.term.value.trim() && !lookup.loading.value"
            class="range-picker__empty"
        >
            {{ t('territoryProduct.range.noResults') }}
        </p>
    </div>
</template>

<style scoped>
.range-picker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.range-picker__results {
    list-style: none;
    margin: 0;
    padding: 4px;
    max-height: 200px;
    overflow-y: auto;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--app-surface);
}

.range-picker__option {
    width: 100%;
    padding: 6px 8px;
    border: none;
    background: transparent;
    color: var(--el-text-color-primary);
    font: inherit;
    text-align: start;
    cursor: pointer;
    border-radius: 8px;
}

.range-picker__option:hover {
    background: var(--app-row-hover);
}

.range-picker__empty {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
