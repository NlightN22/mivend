<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvDateField, MvStatusBadge } from '@mivend/ui-kit';
import { isScheduleDirty, type PolicyRow } from '../../utils/checkPolicyRows';
import { formatDate } from '../../i18n/format';

const props = defineProps<{ row: PolicyRow; saving: boolean }>();
const emit = defineEmits<{ save: [allStages: boolean] }>();
const { t } = useI18n();
const allStages = ref(false);
const day = (iso: string): string => formatDate(`${iso}T00:00:00`);

const refusal = computed(() =>
    props.row.scheduleRefusal
        ? t(`settingsSystem.policies.schedule.refusal.${props.row.scheduleRefusal}`)
        : '',
);
const badge = computed((): { variant: 'neutral' | 'warning' | 'success'; text: string } | null => {
    const { scheduleState, warnFrom, blockFrom } = props.row;
    if (scheduleState === 'notStarted') {
        return {
            variant: 'neutral',
            text: t('settingsSystem.policies.schedule.state.notStarted', { date: day(warnFrom) }),
        };
    }
    if (scheduleState === 'warnOnly') {
        return {
            variant: 'warning',
            text: t('settingsSystem.policies.schedule.state.warnOnly', { date: day(blockFrom) }),
        };
    }
    if (scheduleState === 'inForce') {
        return { variant: 'success', text: t('settingsSystem.policies.schedule.state.inForce') };
    }
    return null;
});
const invalidOrder = computed(
    () => !!props.row.warnFrom && !!props.row.blockFrom && props.row.blockFrom < props.row.warnFrom,
);
</script>

<template>
    <div class="schedule" data-testid="check-schedule">
        <p v-if="refusal" class="schedule__reason" data-testid="schedule-refusal">{{ refusal }}</p>
        <template v-else>
            <label class="schedule__field">
                <span>{{ t('settingsSystem.policies.schedule.warnFrom') }}</span>
                <MvDateField v-model="row.warnFrom" :error="invalidOrder" />
            </label>
            <label class="schedule__field">
                <span>{{ t('settingsSystem.policies.schedule.blockFrom') }}</span>
                <MvDateField v-model="row.blockFrom" :error="invalidOrder" />
            </label>
            <p v-if="invalidOrder" class="schedule__reason" data-testid="schedule-order-error">
                {{ t('settingsSystem.policies.schedule.datesReversed') }}
            </p>
            <MvCheckbox v-model="allStages" data-testid="schedule-all-stages">
                {{ t('settingsSystem.policies.schedule.allStages') }}
            </MvCheckbox>
            <MvButton
                size="sm"
                :disabled="!isScheduleDirty(row) || invalidOrder || saving"
                data-testid="schedule-save"
                @click="emit('save', allStages)"
            >
                {{ t('settingsSystem.policies.schedule.save') }}
            </MvButton>
            <MvStatusBadge v-if="badge" :variant="badge.variant">{{ badge.text }}</MvStatusBadge>
        </template>
    </div>
</template>

<style scoped>
.schedule {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 170px;
}

.schedule__field {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.schedule__reason {
    margin: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}
</style>
