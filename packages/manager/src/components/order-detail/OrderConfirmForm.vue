<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvInput } from '@mivend/ui-kit';

const { t } = useI18n();
defineProps<{ days: string; reason: string; submitting: boolean }>();
const emit = defineEmits<{
    'update:days': [value: string];
    'update:reason': [value: string];
    submit: [];
}>();
</script>

<template>
    <div class="confirm-form">
        <label class="confirm-form__label">
            {{ t('orderDetail.confirm.period') }}
            <MvInput
                size="sm"
                type="number"
                :model-value="days"
                @update:model-value="emit('update:days', $event)"
            />
        </label>
        <label class="confirm-form__label">
            {{ t('reservationTerm.confirm.reason') }}
            <MvInput
                size="sm"
                :maxlength="4000"
                :model-value="reason"
                @update:model-value="emit('update:reason', $event)"
            />
        </label>
        <p class="confirm-form__hint">{{ t('reservationTerm.confirm.hint') }}</p>
        <MvButton :loading="submitting" @click="emit('submit')">{{
            t('orderDetail.actions.confirm')
        }}</MvButton>
    </div>
</template>

<style scoped>
.confirm-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 320px;
}

.confirm-form__hint {
    margin: 0;
    font-size: 12px;
    color: var(--app-text-grey);
}

.confirm-form__label {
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
