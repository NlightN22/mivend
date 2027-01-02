<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useUiLabels } from '../../utils/uiLabels';
import { useUiLocale } from '../../utils/uiLocale';
import { currentMonth, isMonthAllowed, monthNames, monthOf } from './monthFieldText';
const uiLabel = useUiLabels();
const locale = useUiLocale();

// The month grid of one year with year steps, shared by the popover and the phone sheet of MvMonthField.
const props = defineProps<{ modelValue: string; min: string; max: string; clearable: boolean }>();
const emit = defineEmits<{ pick: [value: string]; clear: [] }>();

const viewYear = ref(Number(props.modelValue.slice(0, 4)) || new Date().getFullYear());
watch(
    () => props.modelValue,
    v => {
        if (v) viewYear.value = Number(v.slice(0, 4));
    },
);
const names = computed(() => monthNames(locale.value));
const today = computed(() => currentMonth());
const cells = computed(() =>
    names.value.map((name, i) => {
        const value = monthOf(viewYear.value, i + 1);
        return {
            value,
            name,
            selected: value === props.modelValue,
            current: value === today.value,
            allowed: isMonthAllowed(value, props.min, props.max),
        };
    }),
);
</script>

<template>
    <div>
        <div class="mv-month-panel__years">
            <button
                type="button"
                class="mv-month-panel__step"
                :aria-label="uiLabel('previousYear', 'Previous year')"
                @click="viewYear -= 1"
            >
                ‹
            </button>
            <strong data-testid="month-field-year">{{ viewYear }}</strong>
            <button
                type="button"
                class="mv-month-panel__step"
                :aria-label="uiLabel('nextYear', 'Next year')"
                @click="viewYear += 1"
            >
                ›
            </button>
        </div>
        <div class="mv-month-panel__grid">
            <button
                v-for="cell in cells"
                :key="cell.value"
                type="button"
                class="mv-month-panel__cell"
                :class="{
                    'mv-month-panel__cell--selected': cell.selected,
                    'mv-month-panel__cell--current': cell.current,
                }"
                :disabled="!cell.allowed"
                :aria-pressed="cell.selected"
                :data-month="cell.value"
                @click="emit('pick', cell.value)"
            >
                {{ cell.name }}
            </button>
        </div>
        <div class="mv-month-panel__actions">
            <button
                v-if="clearable && modelValue"
                type="button"
                class="mv-month-panel__link"
                @click="emit('clear')"
            >
                {{ uiLabel('clearMonth', 'Clear') }}
            </button>
            <button
                type="button"
                class="mv-month-panel__link"
                :disabled="!isMonthAllowed(today, min, max)"
                @click="emit('pick', today)"
            >
                {{ uiLabel('thisMonth', 'This month') }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.mv-month-panel__years {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
}
.mv-month-panel__step {
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    font-size: 20px;
    color: var(--el-text-color-primary);
    cursor: pointer;
}
.mv-month-panel__step:hover {
    background: var(--app-slate-bg);
}
.mv-month-panel__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
}
.mv-month-panel__cell {
    min-height: 36px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    font-size: 13px;
    color: var(--el-text-color-primary);
    cursor: pointer;
}
.mv-month-panel__cell:hover:not(:disabled) {
    background: var(--app-slate-bg);
}
.mv-month-panel__cell--current {
    border-color: var(--el-border-color);
}
.mv-month-panel__cell--selected,
.mv-month-panel__cell--selected:hover:not(:disabled) {
    background: var(--app-brand-fill);
    color: var(--app-primary-btn-text, var(--el-color-white));
}
.mv-month-panel__cell:disabled {
    opacity: 0.4;
    cursor: not-allowed;
}
.mv-month-panel__actions {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
}
.mv-month-panel__link {
    min-height: 32px;
    padding: 0 6px;
    border: 0;
    background: transparent;
    font-size: 13px;
    color: var(--el-color-primary);
    cursor: pointer;
}
.mv-month-panel__link:disabled {
    opacity: 0.4;
    cursor: not-allowed;
}
@media (max-width: 640px) {
    .mv-month-panel__cell,
    .mv-month-panel__step {
        min-height: 44px;
    }
}
</style>
