<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvCheckbox, MvInput } from '@mivend/ui-kit';
import type { RangeOption } from '../../api/territoryProduct';
import { useDebouncedSearch } from '../../composables/useDebouncedSearch';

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

const toggle = (id: string): void =>
    emit(
        'update:modelValue',
        props.modelValue.includes(id)
            ? props.modelValue.filter(v => v !== id)
            : [...props.modelValue, id],
    );
</script>

<template>
    <div class="range-picker">
        <ul v-if="chosen.length" class="range-picker__list">
            <li v-for="item in chosen" :key="item.id">
                <MvCheckbox
                    :model-value="true"
                    :label="item.label"
                    @update:model-value="toggle(item.id)"
                />
            </li>
        </ul>
        <MvInput v-model="lookup.term.value" :placeholder="placeholder" />
        <ul v-if="results.length" class="range-picker__list">
            <li v-for="item in results" :key="item.id">
                <MvCheckbox
                    :model-value="false"
                    :label="item.label"
                    @update:model-value="toggle(item.id)"
                />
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
}

.range-picker__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 200px;
    overflow-y: auto;
}

.range-picker__empty {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
