<script setup lang="ts">
import { computed, onMounted, ref, toRef, watch } from 'vue';
import { useUiLabels } from '../../utils/uiLabels';
import { filterOptionsByQuery } from '../MvColumnFilter/filterOptionsByQuery';
import MvInput from '../MvInput/MvInput.vue';
import { NOT_SPECIFIED_VALUE, type FilterOption } from './filterBuilderTypes';
import { groupTokenId, groupTokenName } from './filterReference';
import { SUGGEST_MAX_ITEMS, type SuggestFetcher, useSuggestions } from './useSuggestions';
const uiLabel = useUiLabels();

// The one multi-value picker: local `options` or a server `suggest`, the first 10 on open, chips for the picked.
const props = defineProps<{
    modelValue: string[];
    options?: FilterOption[];
    suggest?: SuggestFetcher;
    nullable?: boolean;
    nullableLabelKey?: string;
    testid?: string;
    // Values are group tokens (`id:path`): read as the path, unique by the id.
    group?: boolean;
    autofocus?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();

interface Row {
    value: string;
    label: string;
    hint?: string;
}

const root = ref<HTMLElement | null>(null);
const text = ref('');
const open = ref(false);
const active = ref(-1);
const listId = `mv-picker-${Math.random().toString(36).slice(2, 9)}`;
const remote = computed(() => !props.options && !!props.suggest);
const remoteState = useSuggestions(toRef(props, 'suggest'), 0);

const same = (a: string, b: string): boolean =>
    props.group ? groupTokenId(a) === groupTokenId(b) : a === b;
const isPicked = (value: string): boolean => props.modelValue.some(v => same(v, value));
const notSpecifiedLabel = computed(() =>
    props.nullableLabelKey
        ? uiLabel(props.nullableLabelKey, props.nullableLabelKey)
        : uiLabel('notSpecified', 'Not specified'),
);

function labelOf(value: string): string {
    if (value === NOT_SPECIFIED_VALUE) return notSpecifiedLabel.value;
    if (props.group) return groupTokenName(value);
    return props.options?.find(o => o.value === value)?.label ?? value;
}

const found = computed<Row[]>(() => {
    if (remote.value) {
        return remoteState.items.value.map(v => ({ value: v, label: labelOf(v) }));
    }
    return filterOptionsByQuery(props.options ?? [], text.value);
});
const free = computed(() => found.value.filter(r => !isPicked(r.value)));
const capped = computed(() =>
    remote.value ? remoteState.capped.value : free.value.length > SUGGEST_MAX_ITEMS,
);
const rows = computed<Row[]>(() => {
    const list = free.value.slice(0, SUGGEST_MAX_ITEMS);
    const offerNull =
        props.nullable &&
        !isPicked(NOT_SPECIFIED_VALUE) &&
        filterOptionsByQuery(
            [{ value: NOT_SPECIFIED_VALUE, label: notSpecifiedLabel.value }],
            text.value,
        ).length > 0;
    return offerNull
        ? [{ value: NOT_SPECIFIED_VALUE, label: notSpecifiedLabel.value }, ...list]
        : list;
});
const showEmpty = computed(() => open.value && !remote.value && rows.value.length === 0);

watch(rows, () => (active.value = -1));

// Picking a column in the filter panel lands here: focus opens the first 10 straight away.
onMounted(() => {
    if (props.autofocus) root.value?.querySelector('input')?.focus();
});

function refresh(): void {
    if (remote.value) remoteState.query(text.value);
}
function show(): void {
    open.value = true;
    refresh();
}
function hide(): void {
    open.value = false;
    active.value = -1;
    remoteState.close();
}
function onInput(next: string): void {
    text.value = next;
    open.value = true;
    refresh();
}
function pick(row: Row): void {
    emit('update:modelValue', [...props.modelValue, row.value]);
    text.value = '';
    active.value = -1;
    refresh();
}
function remove(value: string): void {
    emit(
        'update:modelValue',
        props.modelValue.filter(v => v !== value),
    );
}
function onKey(event: KeyboardEvent): void {
    const count = rows.value.length;
    if (event.key === 'Escape' && open.value) {
        hide();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count) {
        if (!open.value) show();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        active.value = (active.value + step + count) % count;
    } else if (event.key === 'Enter' && open.value && active.value >= 0) {
        pick(rows.value[active.value]!);
    } else {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
}
</script>

<template>
    <div ref="root" class="mv-picker">
        <MvInput
            :model-value="text"
            size="sm"
            :placeholder="uiLabel('searchToAdd', 'Search to add')"
            :aria-label="uiLabel('searchToAdd', 'Search to add')"
            :data-testid="testid"
            autocomplete="off"
            role="combobox"
            aria-autocomplete="list"
            :aria-expanded="open"
            :aria-controls="listId"
            :aria-activedescendant="active >= 0 ? `${listId}-${active}` : undefined"
            @update:model-value="onInput"
            @focus="show"
            @click="show"
            @keydown="onKey"
            @blur="hide"
        />
        <ul v-if="open && rows.length" :id="listId" class="mv-picker__list" role="listbox">
            <li
                v-for="(row, index) in rows"
                :id="`${listId}-${index}`"
                :key="row.value"
                class="mv-picker__option"
                :class="{ 'mv-picker__option--active': index === active }"
                role="option"
                :aria-selected="index === active"
                :data-value="row.value"
                data-testid="filter-suggestion"
                @mousedown.prevent="pick(row)"
            >
                <span>{{ row.label }}</span>
                <span v-if="row.hint" class="mv-picker__hint">{{ row.hint }}</span>
            </li>
            <li
                v-if="capped"
                class="mv-picker__note"
                role="presentation"
                data-testid="filter-picker-capped"
            >
                {{ uiLabel('pickerCapped', 'Showing the first 10, keep typing to narrow') }}
            </li>
        </ul>
        <p v-if="showEmpty" class="mv-picker__note" data-testid="filter-picker-empty">
            {{ uiLabel('pickerEmpty', 'Nothing found') }}
        </p>
        <ul v-if="modelValue.length" class="mv-picker__picked">
            <li v-for="value in modelValue" :key="value" data-testid="filter-picked">
                <span>{{ labelOf(value) }}</span>
                <button
                    type="button"
                    :aria-label="`${uiLabel('remove', 'Remove')} ${labelOf(value)}`"
                    @click="remove(value)"
                >
                    ×
                </button>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.mv-picker__list {
    margin: 4px 0 0;
    padding: 4px;
    max-height: 240px;
    overflow-y: auto;
    list-style: none;
    border: 1px solid var(--el-border-color);
    border-radius: 12px;
    background: var(--app-surface);
}

.mv-picker__option {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 13px;
    color: var(--el-text-color-primary);
    cursor: pointer;
    overflow-wrap: anywhere;
}

.mv-picker__option--active,
.mv-picker__option:hover {
    background: var(--el-color-primary-light-9);
}

.mv-picker__hint,
.mv-picker__note {
    font-size: 11px;
    color: var(--el-text-color-secondary);
}

.mv-picker__note {
    margin: 0;
    padding: 4px 10px;
}

.mv-picker__picked {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
}

.mv-picker__picked li {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 8px;
    font-size: 12px;
    background: var(--el-color-primary-light-9);
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
}

.mv-picker__picked button {
    border: 0;
    background: none;
    padding: 0;
    min-width: 24px;
    min-height: 24px;
    cursor: pointer;
    color: var(--el-text-color-secondary);
}
@media (pointer: coarse) {
    .mv-picker__option {
        align-items: center;
        min-height: 44px;
        font-size: 14px;
    }

    .mv-picker__picked li {
        min-height: 36px;
        padding: 2px 4px 2px 10px;
    }

    .mv-picker__picked button {
        min-width: 36px;
        min-height: 36px;
    }
}
</style>
