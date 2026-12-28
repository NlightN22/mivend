<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvCheckbox } from '@mivend/ui-kit';

const props = defineProps<{ modelValue: boolean; customers: number; hasGroupValue: boolean }>();
defineEmits<{ 'update:modelValue': [value: boolean] }>();
const { t } = useI18n();
// Same bound as the server scan (MAX_BELOW_FLOOR_COUNTERPARTIES).
const MAX_CUSTOMERS = 200;
const eligible = computed(
    () => props.hasGroupValue && props.customers >= 1 && props.customers <= MAX_CUSTOMERS,
);
</script>

<template>
    <div class="grant-below-floor" data-testid="grant-below-floor">
        <MvCheckbox
            :model-value="modelValue && eligible"
            :disabled="!eligible"
            multiline
            :label="t('discounts.form.belowFloor.label')"
            @update:model-value="$emit('update:modelValue', $event)"
        />
        <p class="grant-below-floor__hint">
            {{
                eligible
                    ? t('discounts.form.belowFloor.hint')
                    : t('discounts.form.belowFloor.notEligible', { max: MAX_CUSTOMERS })
            }}
        </p>
    </div>
</template>

<style scoped>
.grant-below-floor {
    display: grid;
    gap: 4px;
}

.grant-below-floor__hint {
    margin: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}
</style>
