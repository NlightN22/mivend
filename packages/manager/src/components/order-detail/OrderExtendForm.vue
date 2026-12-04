<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvInput, MvNotice } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';

const { t } = useI18n();
defineProps<{
    endDate: string;
    reason: string;
    current: string | null;
    submitting: boolean;
    error: string;
}>();
const emit = defineEmits<{
    'update:endDate': [value: string];
    'update:reason': [value: string];
    submit: [];
}>();
</script>

<template>
    <div class="extend-form">
        <p v-if="current" class="extend-form__hint">
            {{ t('reservationTerm.extend.current', { date: formatDate(current) }) }}
        </p>
        <label class="extend-form__label">
            {{ t('reservationTerm.extend.newDate') }}
            <MvDateField
                :model-value="endDate"
                @update:model-value="emit('update:endDate', $event)"
            />
        </label>
        <label class="extend-form__label">
            {{ t('reservationTerm.extend.reason') }}
            <MvInput
                size="sm"
                :maxlength="4000"
                :model-value="reason"
                @update:model-value="emit('update:reason', $event)"
            />
        </label>
        <p class="extend-form__hint">{{ t('reservationTerm.card.pendingHint') }}</p>
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
        <MvButton :loading="submitting" @click="emit('submit')">
            {{ t('reservationTerm.extend.submit') }}
        </MvButton>
    </div>
</template>

<style scoped>
.extend-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.extend-form__hint {
    margin: 0;
    font-size: 12px;
    color: var(--app-text-grey);
}

.extend-form__label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-weight: 800;
    color: var(--app-text-grey);
}
</style>
