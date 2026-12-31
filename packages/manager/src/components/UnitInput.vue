<script setup lang="ts">
import { MvInput } from '@mivend/ui-kit';

defineProps<{
    modelValue: string;
    unit: string;
    ariaLabel?: string;
    size?: 'md' | 'sm';
    disabled?: boolean;
}>();
defineEmits<{ 'update:modelValue': [value: string] }>();
</script>

<template>
    <span class="unit-input">
        <MvInput
            :model-value="modelValue"
            :size="size"
            :disabled="disabled"
            :aria-label="ariaLabel"
            inputmode="decimal"
            @update:model-value="$emit('update:modelValue', $event)"
        />
        <span class="unit-input__unit">{{ unit }}</span>
    </span>
</template>

<style scoped>
.unit-input {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}
.unit-input__unit {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
