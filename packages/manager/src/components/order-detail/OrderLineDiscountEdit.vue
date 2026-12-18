<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvDocumentSuffixInput } from '@mivend/ui-kit';
import type { DiscountState } from '../../composables/useOrderLineEdit';

const { t } = useI18n();
defineProps<{ percent: string; base: DiscountState; disabled: boolean }>();
defineEmits<{ 'update:percent': [value: string] }>();
</script>

<template>
    <div class="discount-edit">
        <MvDocumentSuffixInput
            :model-value="percent"
            suffix="%"
            :label="t('orderLines.line.discountPercent')"
            :disabled="disabled || base !== 'ready'"
            @update:model-value="$emit('update:percent', $event)"
        />
        <span v-if="base !== 'ready'" class="discount-edit__hint" role="status">{{
            base === 'failed'
                ? t('orderLines.line.discountBaseFailed')
                : t('orderLines.line.discountBaseLoading')
        }}</span>
    </div>
</template>

<style scoped>
.discount-edit {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 150px;
}

.discount-edit__hint {
    color: var(--app-text-grey);
    font-size: 12px;
}
</style>
