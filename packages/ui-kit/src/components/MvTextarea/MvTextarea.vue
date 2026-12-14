<script setup lang="ts">
withDefaults(
    defineProps<{
        modelValue: string;
        rows?: number;
        placeholder?: string;
        maxlength?: number;
        disabled?: boolean;
        error?: boolean;
    }>(),
    { rows: 3 },
);

defineEmits<{ 'update:modelValue': [value: string] }>();
</script>

<template>
    <textarea
        :class="['mv-textarea', { 'mv-textarea--error': error }]"
        :value="modelValue"
        :rows="rows"
        :placeholder="placeholder"
        :maxlength="maxlength"
        :disabled="disabled"
        :aria-invalid="error || undefined"
        @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
</template>

<style scoped>
.mv-textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
    font-family: inherit;
    font-size: 14px;
    resize: vertical;
    outline: none;
}

.mv-textarea:focus {
    border-color: var(--el-color-primary-light-7);
    box-shadow: 0 0 0 4px var(--el-color-primary-light-9);
    background: var(--app-surface);
}

.mv-textarea--error {
    border-color: var(--app-danger-btn);
}

.mv-textarea:disabled {
    opacity: 0.6;
    cursor: not-allowed;
}
</style>
