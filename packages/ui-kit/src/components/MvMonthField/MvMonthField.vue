<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Calendar } from '@element-plus/icons-vue';
import { useUiLabels } from '../../utils/uiLabels';
import MvMonthPanel from './MvMonthPanel.vue';
import { useAnchoredPanel } from '../../composables/useAnchoredPanel';
import { useIsMobileViewport } from '../../composables/useIsMobileViewport';
import { isMonthAllowed, isoToDisplay, maskMonth, parseMaskedMonth } from './monthFieldText';
const uiLabel = useUiLabels();

// One month input: a masked MM.YYYY field with a month-grid popover (bottom sheet on phones); the value is YYYY-MM, '' is no value.
const props = withDefaults(
    defineProps<{
        modelValue: string;
        min?: string;
        max?: string;
        clearable?: boolean;
        placeholder?: string;
        error?: boolean;
        disabled?: boolean;
        ariaLabel?: string;
    }>(),
    {
        min: '',
        max: '',
        clearable: true,
        placeholder: 'MM.YYYY',
        error: false,
        disabled: false,
        ariaLabel: '',
    },
);
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const rootEl = ref<HTMLElement | null>(null);
const panelEl = ref<HTMLElement | null>(null);
const open = ref(false);
const text = ref(isoToDisplay(props.modelValue));
const invalid = ref(false);
const sheet = useIsMobileViewport(640);
const { style } = useAnchoredPanel({ open, anchor: () => rootEl.value, width: 264, sheet });
watch(
    () => props.modelValue,
    v => {
        text.value = isoToDisplay(v);
        invalid.value = false;
    },
);

function onInput(event: Event): void {
    text.value = maskMonth((event.target as HTMLInputElement).value);
    const iso = parseMaskedMonth(text.value);
    invalid.value = !iso && text.value.length === 7;
    if (iso && isMonthAllowed(iso, props.min, props.max)) emit('update:modelValue', iso);
    else if (!text.value) emit('update:modelValue', '');
}
function pick(value: string): void {
    emit('update:modelValue', value);
    open.value = false;
}
function clear(): void {
    emit('update:modelValue', '');
    open.value = false;
}
function onDocClick(e: MouseEvent): void {
    const path = e.composedPath();
    if (path.includes(rootEl.value as EventTarget) || path.includes(panelEl.value as EventTarget))
        return;
    open.value = false;
}
function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && open.value) {
        open.value = false;
        e.stopImmediatePropagation();
    }
}
onMounted(() => {
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeydown, true);
});
onBeforeUnmount(() => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKeydown, true);
});
</script>

<template>
    <div ref="rootEl" class="mv-month-field">
        <input
            class="mv-month-field__input"
            :class="{ 'mv-month-field__input--invalid': invalid || error }"
            :aria-invalid="invalid || error || undefined"
            :aria-label="ariaLabel || undefined"
            type="text"
            inputmode="numeric"
            :disabled="disabled"
            :placeholder="placeholder"
            :value="text"
            @input="onInput"
        />
        <button
            type="button"
            class="mv-month-field__toggle"
            :disabled="disabled"
            :aria-label="uiLabel('openMonthPicker', 'Choose month')"
            :aria-expanded="open"
            @click="open = !open"
        >
            <Calendar />
        </button>
        <p v-if="invalid" class="mv-month-field__error">
            {{ uiLabel('notRealMonth', 'Not a real month') }}
        </p>
        <Teleport to="body">
            <div
                v-if="open"
                class="mv-month-field__backdrop"
                :class="{ 'mv-month-field__backdrop--sheet': sheet }"
            />
            <div
                v-if="open"
                ref="panelEl"
                class="mv-month-field__panel"
                :class="{ 'mv-month-field__panel--sheet': sheet }"
                :style="style"
                role="dialog"
                data-testid="month-field-panel"
                data-mv-nested
            >
                <MvMonthPanel
                    :model-value="modelValue"
                    :min="min"
                    :max="max"
                    :clearable="clearable"
                    @pick="pick"
                    @clear="clear"
                />
            </div>
        </Teleport>
    </div>
</template>

<style scoped>
<style scoped > .mv-month-field {
    position: relative;
    display: block;
    width: 100%;
}
.mv-month-field__input {
    box-sizing: border-box;
    width: 100%;
    height: 32px;
    padding: 0 34px 0 10px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--el-fill-color-light);
    font-size: 13px;
    color: var(--el-text-color-primary);
}
.mv-month-field__input:focus {
    outline: none;
    border-color: var(--el-color-primary);
}
.mv-month-field__input--invalid {
    border-color: var(--el-color-danger, var(--app-danger-btn-hover));
}
.mv-month-field__input:disabled,
.mv-month-field__toggle:disabled {
    opacity: 0.6;
    cursor: not-allowed;
}
.mv-month-field__toggle {
    position: absolute;
    top: 4px;
    right: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--el-text-color-secondary);
    cursor: pointer;
}
.mv-month-field__toggle:hover {
    background: var(--app-slate-bg);
}
.mv-month-field__toggle svg {
    width: 14px;
    height: 14px;
}
.mv-month-field__error {
    margin: 2px 0 0;
    font-size: 11px;
    color: var(--el-color-danger, var(--app-danger-btn-hover));
}
.mv-month-field__backdrop--sheet {
    position: fixed;
    inset: 0;
    z-index: calc(var(--mv-z-popover) + 1);
    background: var(--app-ink-10);
}
.mv-month-field__panel {
    position: fixed;
    z-index: calc(var(--mv-z-popover) + 2);
    box-sizing: border-box;
    padding: 10px;
    background: var(--app-surface);
    border: 1px solid var(--el-border-color);
    border-radius: 10px;
    box-shadow: 0 10px 30px var(--app-ink-10);
}
.mv-month-field__panel--sheet {
    inset: auto 0 0;
    padding: 16px 16px 24px;
    border-radius: 16px 16px 0 0;
}
</style>
