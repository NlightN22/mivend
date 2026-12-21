<script setup lang="ts">
import { MvTooltip } from '@mivend/ui-kit';
import { IconInfoCircle } from '@tabler/icons-vue';
import { useI18n } from 'vue-i18n';

defineProps<{ days: number }>();
const { t } = useI18n();
</script>

<template>
    <MvTooltip>
        <template #trigger>
            <button
                type="button"
                class="confirm-hint"
                :aria-label="t('orderDetail.confirmHint.label')"
                data-testid="confirm-hint"
            >
                <IconInfoCircle :size="20" aria-hidden="true" />
            </button>
        </template>
        <p class="confirm-hint__text">{{ t('orderDetail.confirmHint.confirms') }}</p>
        <p class="confirm-hint__text">
            {{ t('orderDetail.confirmHint.autoCancel', { days }) }}
        </p>
    </MvTooltip>
</template>

<style scoped>
.confirm-hint {
    display: inline-flex;
    align-items: center;
    padding: 6px;
    border: none;
    background: none;
    color: var(--app-text-body2);
    cursor: pointer;
}

.confirm-hint__text + .confirm-hint__text {
    margin-top: 8px;
}
</style>
