<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvDocumentSuffixInput } from '@mivend/ui-kit';

const { t } = useI18n();
defineProps<{ percent: string; disabled: boolean }>();
defineEmits<{ 'update:percent': [value: string] }>();
</script>

<template>
    <div class="discount-edit">
        <MvDocumentSuffixInput
            :model-value="percent"
            suffix="%"
            :label="t('orderLines.line.discountPercent')"
            :disabled="disabled"
            @update:model-value="$emit('update:percent', $event)"
        />
    </div>
</template>

<style scoped>
.discount-edit {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 150px;
}
</style>
