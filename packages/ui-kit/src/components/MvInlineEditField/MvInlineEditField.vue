<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { IconCheck, IconPencil, IconX } from '@tabler/icons-vue';
import { useUiLabels } from '../../utils/uiLabels';

const props = withDefaults(
    defineProps<{
        modelValue: string;
        canEdit?: boolean;
        maxlength?: number;
        required?: boolean;
        // Saves the new value; a rejected promise keeps the field open and shows `errorText`.
        save: (value: string) => Promise<void>;
        errorText?: string;
    }>(),
    { canEdit: false, maxlength: 200, required: true, errorText: '' },
);
const uiLabel = useUiLabels();

const editing = ref(false);
const draft = ref('');
const saving = ref(false);
const failed = ref(false);
const input = ref<HTMLInputElement | null>(null);

async function start(): Promise<void> {
    draft.value = props.modelValue;
    failed.value = false;
    editing.value = true;
    await nextTick();
    input.value?.focus();
    input.value?.select();
}

function cancel(): void {
    editing.value = false;
    failed.value = false;
}

async function commit(): Promise<void> {
    const next = draft.value.trim();
    if (saving.value || (props.required && next === '')) return;
    if (next === props.modelValue) return cancel();
    saving.value = true;
    failed.value = false;
    try {
        await props.save(next);
        editing.value = false;
    } catch {
        failed.value = true;
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <span class="inline-edit">
        <template v-if="editing">
            <input
                ref="input"
                v-model="draft"
                class="inline-edit__input"
                :maxlength="maxlength"
                :disabled="saving"
                :aria-label="uiLabel('editField', 'Edit')"
                @keydown.enter.prevent="commit"
                @keydown.esc.prevent="cancel"
            />
            <button
                type="button"
                class="inline-edit__btn inline-edit__btn--ok"
                :aria-label="uiLabel('applyChanges', 'Apply changes')"
                :title="uiLabel('applyChanges', 'Apply changes')"
                :disabled="saving || (required && draft.trim() === '')"
                @click="commit"
            >
                <IconCheck :size="16" />
            </button>
            <button
                type="button"
                class="inline-edit__btn"
                :aria-label="uiLabel('discardChanges', 'Discard changes')"
                :title="uiLabel('discardChanges', 'Discard changes')"
                :disabled="saving"
                @click="cancel"
            >
                <IconX :size="16" />
            </button>
            <span v-if="failed" class="inline-edit__error" role="alert">{{ errorText }}</span>
        </template>
        <template v-else>
            <slot>{{ modelValue }}</slot>
            <button
                v-if="canEdit"
                type="button"
                class="inline-edit__btn"
                :aria-label="uiLabel('editField', 'Edit')"
                :title="uiLabel('editField', 'Edit')"
                @click="start"
            >
                <IconPencil :size="16" />
            </button>
        </template>
    </span>
</template>

<style scoped>
.inline-edit {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.inline-edit__input {
    min-width: 200px;
    max-width: 100%;
    padding: 4px 8px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-sm, 8px);
    background: var(--app-surface);
    color: inherit;
    font: inherit;
}

.inline-edit__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-sm, 8px);
    background: var(--app-surface);
    color: var(--app-text-body3);
    cursor: pointer;
}

.inline-edit__btn:hover:not(:disabled) {
    background: var(--app-row-hover);
}

.inline-edit__btn:disabled {
    cursor: default;
    opacity: 0.5;
}

.inline-edit__btn--ok {
    border-color: var(--app-primary-btn);
    background: var(--app-primary-btn);
    color: var(--app-on-accent);
}

.inline-edit__error {
    flex-basis: 100%;
    font-size: 12px;
    color: var(--el-color-danger);
}
</style>
