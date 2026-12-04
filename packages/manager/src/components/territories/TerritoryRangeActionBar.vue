<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';

defineProps<{
    validFrom: string;
    dateFixed: boolean;
    dateInvalid: boolean;
    saving: boolean;
    canSave: boolean;
    canView: boolean;
}>();
const emit = defineEmits<{
    'update:validFrom': [value: string];
    view: [];
    cancel: [];
}>();
const { t } = useI18n();
const editing = ref(false);
</script>

<template>
    <div class="range-actions">
        <div class="range-actions__from">
            <span class="range-actions__label">{{
                t('territoryProduct.range.effectiveFrom')
            }}</span>
            <strong v-if="dateFixed">{{ formatDate(validFrom) }}</strong>
            <MvDateField
                v-else-if="editing"
                :model-value="validFrom"
                @update:model-value="
                    emit('update:validFrom', $event);
                    editing = false;
                "
            />
            <button
                v-else
                type="button"
                class="range-actions__value"
                :class="{ 'range-actions__value--invalid': dateInvalid }"
                @click="editing = true"
            >
                {{ validFrom ? formatDate(validFrom) : t('territoryProduct.range.today') }}
            </button>
        </div>
        <div class="range-actions__buttons">
            <MvButton
                variant="secondary"
                native-type="button"
                :disabled="!canView"
                @click="emit('view')"
                >{{ t('territoryProduct.range.viewProducts') }}</MvButton
            >
            <MvButton variant="secondary" native-type="button" @click="emit('cancel')">{{
                t('common.cancel')
            }}</MvButton>
            <MvButton native-type="submit" :loading="saving" :disabled="!canSave">{{
                t('territoryProduct.range.save')
            }}</MvButton>
        </div>
    </div>
</template>

<style scoped>
.range-actions {
    position: sticky;
    bottom: 0;
    z-index: 3;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;
    padding: 10px 14px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--app-surface);
}

.range-actions__from {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
}

.range-actions__label {
    color: var(--app-text-grey);
}

.range-actions__value {
    border: none;
    background: transparent;
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    text-decoration: underline dotted;
    color: var(--el-text-color-primary);
}

.range-actions__value--invalid {
    color: var(--el-color-danger);
}

.range-actions__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

@media (max-width: 1180px) {
    .range-actions {
        bottom: var(--mv-bottom-bar-height);
        padding: 8px 10px;
        gap: 8px;
    }

    .range-actions__from,
    .range-actions__buttons {
        flex-wrap: nowrap;
        width: 100%;
    }

    .range-actions__from {
        font-size: 13px;
        white-space: nowrap;
    }

    .range-actions__buttons > * {
        flex: 1 1 auto;
        min-width: 0;
        padding-inline: 8px;
    }

    .range-actions__buttons > :last-child {
        flex: 0 0 auto;
    }

    .range-actions__buttons {
        justify-content: flex-end;
        gap: 6px;
    }
}
</style>
