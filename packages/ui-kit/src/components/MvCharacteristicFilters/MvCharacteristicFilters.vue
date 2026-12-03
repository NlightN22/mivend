<script setup lang="ts">
import { onBeforeUnmount, reactive, watch } from 'vue';

export interface CharacteristicFilterField {
    key: string;
    kind: 'number' | 'boolean' | 'text';
    min?: number | null;
    max?: number | null;
}

export interface CharacteristicFilterValue {
    min?: number | null;
    max?: number | null;
    value?: boolean | null;
    contains?: string;
}

export interface CharacteristicFiltersLabels {
    from: string;
    to: string;
    any: string;
    yes: string;
    no: string;
    contains: string;
}

const DEFAULT_LABELS: CharacteristicFiltersLabels = {
    from: 'From',
    to: 'To',
    any: 'Any',
    yes: 'Yes',
    no: 'No',
    contains: 'Contains',
};

const DEBOUNCE_MS = 600;

const props = defineProps<{
    fields: CharacteristicFilterField[];
    values: Record<string, CharacteristicFilterValue>;
    labels?: Partial<CharacteristicFiltersLabels>;
}>();

const emit = defineEmits<{
    number: [key: string, min: number | null, max: number | null];
    boolean: [key: string, value: boolean | null];
    text: [key: string, contains: string];
}>();

const text = (): CharacteristicFiltersLabels => ({ ...DEFAULT_LABELS, ...props.labels });

const local = reactive<Record<string, string>>({});
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function slot(key: string, part: 'min' | 'max' | 'contains'): string {
    return `${key}\u0000${part}`;
}

function sync(): void {
    for (const f of props.fields) {
        const v = props.values[f.key];
        local[slot(f.key, 'min')] = v?.min != null ? String(v.min) : '';
        local[slot(f.key, 'max')] = v?.max != null ? String(v.max) : '';
        local[slot(f.key, 'contains')] = v?.contains ?? '';
    }
}
watch(() => [props.fields, props.values], sync, { immediate: true, deep: true });

function parseBound(raw: string): number | null {
    if (raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
}

function debounced(id: string, run: () => void): void {
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(run, DEBOUNCE_MS));
}

function onBound(key: string, part: 'min' | 'max', raw: string): void {
    local[slot(key, part)] = raw;
    debounced(slot(key, part), () => {
        const other = part === 'min' ? 'max' : 'min';
        const mine = parseBound(raw);
        const theirs = parseBound(local[slot(key, other)] ?? '');
        if (mine != null && theirs != null && (part === 'min' ? mine > theirs : theirs > mine)) {
            return;
        }
        if (part === 'min') emit('number', key, mine, theirs);
        else emit('number', key, theirs, mine);
    });
}

onBeforeUnmount(() => {
    timers.forEach(clearTimeout);
    timers.clear();
});

function onContains(key: string, raw: string): void {
    local[slot(key, 'contains')] = raw;
    debounced(slot(key, 'contains'), () => emit('text', key, raw));
}

function boolState(key: string): boolean | null {
    return props.values[key]?.value ?? null;
}
</script>

<template>
    <div v-for="f in fields" :key="f.key" class="mv-characteristic-filter">
        <h2 class="mv-characteristic-filter__title">{{ f.key }}</h2>
        <div v-if="f.kind === 'number'" class="mv-characteristic-filter__row">
            <label class="mv-characteristic-filter__field">
                <span class="mv-characteristic-filter__label">{{ text().from }}</span>
                <input
                    class="mv-characteristic-filter__input"
                    type="number"
                    :value="local[slot(f.key, 'min')]"
                    :placeholder="f.min != null ? String(f.min) : ''"
                    @input="onBound(f.key, 'min', ($event.target as HTMLInputElement).value)"
                />
            </label>
            <label class="mv-characteristic-filter__field">
                <span class="mv-characteristic-filter__label">{{ text().to }}</span>
                <input
                    class="mv-characteristic-filter__input"
                    type="number"
                    :value="local[slot(f.key, 'max')]"
                    :placeholder="f.max != null ? String(f.max) : ''"
                    @input="onBound(f.key, 'max', ($event.target as HTMLInputElement).value)"
                />
            </label>
        </div>
        <div
            v-else-if="f.kind === 'boolean'"
            class="mv-characteristic-filter__choices"
            role="group"
            :aria-label="f.key"
        >
            <button
                v-for="opt in [
                    { value: null, label: text().any },
                    { value: true, label: text().yes },
                    { value: false, label: text().no },
                ]"
                :key="String(opt.value)"
                type="button"
                class="mv-characteristic-filter__choice"
                :class="{ 'mv-characteristic-filter__choice--on': boolState(f.key) === opt.value }"
                :aria-pressed="boolState(f.key) === opt.value"
                @click="emit('boolean', f.key, opt.value)"
            >
                {{ opt.label }}
            </button>
        </div>
        <input
            v-else
            class="mv-characteristic-filter__input"
            type="text"
            :aria-label="f.key"
            :value="local[slot(f.key, 'contains')]"
            :placeholder="text().contains"
            @input="onContains(f.key, ($event.target as HTMLInputElement).value)"
        />
    </div>
</template>

<style scoped>
.mv-characteristic-filter {
    border-top: 1px solid var(--app-nav-border);
    padding-top: 14px;
    margin-top: 14px;
}

.mv-characteristic-filter__title {
    margin: 0 0 10px;
    font-size: 11px;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--app-text-body2);
    overflow-wrap: anywhere;
}

.mv-characteristic-filter__row {
    display: flex;
    gap: 8px;
}

.mv-characteristic-filter__field {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.mv-characteristic-filter__label {
    font-size: 11px;
    font-weight: 700;
    color: var(--app-text-placeholder);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.mv-characteristic-filter__input {
    width: 100%;
    height: 36px;
    border: 1.5px solid var(--app-nav-border-strong);
    border-radius: 10px;
    padding: 0 10px;
    font-size: 13px;
    font-weight: 700;
    color: var(--app-text-body2);
    background: var(--app-fill-faint);
    font-family: inherit;
    outline: none;
    box-sizing: border-box;
}

.mv-characteristic-filter__input:focus {
    border-color: var(--el-color-primary);
    background: var(--app-surface);
}

.mv-characteristic-filter__choices {
    display: flex;
    gap: 6px;
}

.mv-characteristic-filter__choice {
    flex: 1;
    height: 34px;
    border: 1.5px solid var(--app-nav-border-strong);
    border-radius: 10px;
    background: transparent;
    color: var(--app-nav-label);
    font-size: 13px;
    font-weight: 700;
    font-family: inherit;
    cursor: pointer;
    transition:
        border-color 0.15s,
        color 0.15s;
}

.mv-characteristic-filter__choice:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
}

.mv-characteristic-filter__choice--on {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
    background: var(--app-fill-faint);
}
</style>
