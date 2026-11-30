<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvNotice } from '@mivend/ui-kit';
import type { NotificationTypeSetting } from '../../api/notificationTypes';

const props = defineProps<{
    type: NotificationTypeSetting;
    canEdit: boolean;
    failed: boolean;
}>();
const emit = defineEmits<{ save: [code: string, enabledFrom: string | null] }>();
const { t, te } = useI18n();
const date = ref(props.type.enabledFrom ?? '');
watch(
    () => props.type.enabledFrom,
    value => {
        date.value = value ?? '';
    },
);

const key = (part: string): string => `notificationSettings.types.${props.type.code}.${part}`;
</script>

<template>
    <li class="type-row">
        <div class="type-row__text">
            <h2 class="type-row__title">{{ te(key('label')) ? t(key('label')) : type.code }}</h2>
            <p v-if="te(key('description'))" class="type-row__hint">{{ t(key('description')) }}</p>
            <p class="type-row__state">
                {{
                    type.enabledFrom
                        ? t('notificationSettings.sentFrom', { date: type.enabledFrom })
                        : t('notificationSettings.notSent')
                }}
            </p>
        </div>
        <div class="type-row__controls">
            <MvDateField v-model="date" :aria-label="t('notificationSettings.dateLabel')" />
            <MvButton
                :disabled="!canEdit || !date"
                @click="emit('save', type.code, date || null)"
                >{{ t('common.save') }}</MvButton
            >
            <MvButton
                variant="secondary"
                :disabled="!canEdit || !type.enabledFrom"
                @click="emit('save', type.code, null)"
                >{{ t('notificationSettings.clear') }}</MvButton
            >
        </div>
        <MvNotice v-if="failed" variant="warning">{{
            t('notificationSettings.saveFailed')
        }}</MvNotice>
    </li>
</template>

<style scoped>
.type-row {
    display: grid;
    gap: 12px;
    padding: 14px 0;
    border-bottom: 1px solid var(--app-border);
}
.type-row__title {
    margin: 0;
    font-size: 16px;
}
.type-row__hint,
.type-row__state {
    margin: 4px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
.type-row__controls {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
}
</style>
