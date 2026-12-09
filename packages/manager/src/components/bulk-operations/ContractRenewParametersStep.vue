<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvDateField, MvFormField, MvNotice } from '@mivend/ui-kit';
import { DEFAULT_RENEWAL_MONTHS } from '../../composables/useContractRenewal';

const props = defineProps<{ modelValue: Record<string, unknown> }>();
const emit = defineEmits<{ 'update:modelValue': [parameters: Record<string, unknown>] }>();
const { t } = useI18n();

const byDate = computed(() => typeof props.modelValue.validTo === 'string');

function setMode(date: boolean): void {
    emit('update:modelValue', date ? { validTo: '' } : { termMonths: DEFAULT_RENEWAL_MONTHS });
}
</script>

<template>
    <div class="renew-params">
        <MvNotice variant="info">{{ t('bulkOperations.renewContracts.notice') }}</MvNotice>
        <label class="renew-params__choice">
            <input type="radio" :checked="!byDate" @change="setMode(false)" />
            {{ t('contracts.renew.byMonths') }}
        </label>
        <label class="renew-params__choice">
            <input type="radio" :checked="byDate" @change="setMode(true)" />
            {{ t('bulkOperations.renewContracts.byDate') }}
        </label>
        <MvFormField v-if="byDate" :label="t('bulkOperations.renewContracts.validTo')">
            <MvDateField
                :model-value="String(modelValue.validTo ?? '')"
                @update:model-value="emit('update:modelValue', { validTo: $event })"
            />
        </MvFormField>
    </div>
</template>

<style scoped>
.renew-params {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 720px;
}

.renew-params__choice {
    display: flex;
    gap: 8px;
    cursor: pointer;
}
</style>
