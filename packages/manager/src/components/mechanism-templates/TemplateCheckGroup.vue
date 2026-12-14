<script setup lang="ts">
import { MvCheckbox } from '@mivend/ui-kit';

defineProps<{
    options: Array<{ value: string; label: string }>;
    disabled?: boolean;
    error?: boolean;
}>();
const model = defineModel<string[]>({ required: true });

const toggle = (value: string, on: boolean): void => {
    model.value = on ? [...model.value, value] : model.value.filter(v => v !== value);
};
</script>

<template>
    <div class="check-group">
        <MvCheckbox
            v-for="option in options"
            :key="option.value"
            multiline
            :model-value="model.includes(option.value)"
            :label="option.label"
            :disabled="disabled"
            :error="error"
            @update:model-value="toggle(option.value, $event)"
        />
    </div>
</template>

<style scoped>
.check-group {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px 16px;
}
</style>
