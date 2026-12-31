<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput } from '@mivend/ui-kit';

defineProps<{ error?: string }>();
const value = defineModel<string>('value', { required: true });
const percent = defineModel<string>('percent', { required: true });
const { t } = useI18n();
</script>

<template>
    <fieldset class="equipment-fields" data-testid="contract-equipment-fields">
        <legend>{{ t('contracts.equipment.title') }}</legend>
        <div class="equipment-fields__pair">
            <MvFormField :label="t('contracts.equipment.value')" :error="error">
                <MvInput
                    v-model="value"
                    inputmode="decimal"
                    data-testid="contract-equipment-value"
                />
            </MvFormField>
            <MvFormField :label="t('contracts.equipment.writeOffPercent')">
                <MvInput
                    v-model="percent"
                    inputmode="decimal"
                    data-testid="contract-equipment-percent"
                />
            </MvFormField>
        </div>
        <p class="equipment-fields__hint">{{ t('contracts.equipment.hint') }}</p>
    </fieldset>
</template>

<style scoped>
.equipment-fields {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    margin: 0;
    padding: 12px;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
}

.equipment-fields__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    align-items: end;
}

.equipment-fields__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

@media (max-width: 800px) {
    .equipment-fields__pair {
        grid-template-columns: 1fr;
    }
}
</style>
