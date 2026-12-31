<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvPermissionButton,
    MvFormField,
    MvModal,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import {
    useCycleWindowDialog,
    type CycleWindowScope,
} from '../../composables/useCycleWindowDialog';
import { useCurrency } from '../../composables/useCurrency';
import { formatMonth } from '../../utils/salesMonths';
import UnitInput from '../UnitInput.vue';
import PartnerCycleProfileBlock from './PartnerCycleProfileBlock.vue';
import CycleWindowProgressTable from './CycleWindowProgressTable.vue';

const props = defineProps<{
    scope: CycleWindowScope;
    partnerName: string;
    canEdit: boolean;
    reason: string;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const { t } = useI18n();
const { formatMinorExact, currencySymbol } = useCurrency();
const dialog = useCycleWindowDialog(props.scope);

const KNOWN = [
    'CYCLE_WINDOW_OVERLAP',
    'CYCLE_WINDOW_RANGE',
    'CYCLE_WINDOW_EXPECTED_MONTH',
    'CYCLE_WINDOW_TARGET',
    'HISTORY_UNAVAILABLE',
    'NO_BASIS',
    'FORBIDDEN',
    'NOT_FOUND',
];
const errorText = computed(() => {
    const code = dialog.errorCode.value;
    if (!code) return '';
    return t(`cycleWindows.error.${KNOWN.includes(code) ? code : 'UNKNOWN'}`);
});
const startOptions = computed(() => {
    const [year, mon] = props.scope.planMonth.split('-').map(Number);
    return Array.from({ length: 25 }, (_, i) => {
        const value = new Date(Date.UTC(year, mon - 1 + i - 12, 1)).toISOString().slice(0, 10);
        return { value, label: formatMonth(value) };
    });
});
const countOptions = Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1),
    label: t('cycleWindows.dialog.monthsCount', { n: i + 1 }),
}));
const methodOptions = computed(() =>
    (['expected', 'even', 'history'] as const).map(value => ({
        value,
        label: t(`cycleWindows.method.${value}`),
    })),
);
const expectedOptions = computed(() =>
    dialog.months.value.map(value => ({ value, label: formatMonth(value) })),
);
const valid = computed(
    () =>
        dialog.targetMinor.value !== null &&
        (dialog.method.value !== 'expected' || dialog.expectedMonth.value !== ''),
);
async function save(): Promise<void> {
    if (await dialog.save()) emit('saved');
}
async function remove(): Promise<void> {
    if (await dialog.remove()) emit('saved');
}
</script>

<template>
    <MvModal :title="t('cycleWindows.dialog.title', { name: partnerName })" @close="emit('close')">
        <div class="cycle-dialog" data-testid="cycle-window-dialog">
            <MvNotice variant="info">{{ t('cycleWindows.dialog.hint') }}</MvNotice>
            <MvFormField :label="t('cycleWindows.dialog.start')">
                <MvSelect
                    v-model="dialog.start.value"
                    :options="startOptions"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <MvFormField :label="t('cycleWindows.dialog.count')">
                <MvSelect
                    v-model="dialog.count.value"
                    :options="countOptions"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <MvFormField :label="t('cycleWindows.dialog.target')">
                <UnitInput
                    v-model="dialog.target.value"
                    :unit="currencySymbol()"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <MvFormField :label="t('cycleWindows.dialog.method')">
                <MvSelect
                    v-model="dialog.method.value"
                    picker
                    :options="methodOptions"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <p class="cycle-dialog__hint">
                {{ t(`cycleWindows.methodHint.${dialog.method.value}`) }}
            </p>
            <MvFormField
                v-if="dialog.method.value === 'expected'"
                :label="t('cycleWindows.dialog.expected')"
            >
                <MvSelect
                    v-model="dialog.expectedMonth.value"
                    :options="expectedOptions"
                    :disabled="!canEdit"
                />
            </MvFormField>
            <section data-testid="cycle-preview">
                <h4>{{ t('cycleWindows.dialog.preview') }}</h4>
                <p v-if="dialog.method.value === 'history'" class="cycle-dialog__hint">
                    {{ t('cycleWindows.dialog.previewHistory') }}
                </p>
                <ul v-else-if="dialog.preview.value" class="cycle-dialog__spread">
                    <li v-for="m in dialog.months.value" :key="m">
                        <span>{{ formatMonth(m) }}</span>
                        <span>{{ formatMinorExact(dialog.preview.value.get(m) ?? 0) }}</span>
                    </li>
                </ul>
                <p v-else class="cycle-dialog__hint">{{ t('cycleWindows.dialog.previewNeeds') }}</p>
            </section>
            <section v-if="scope.existing">
                <h4>{{ t('cycleWindows.progress.title') }}</h4>
                <CycleWindowProgressTable :window-id="scope.existing.id" />
            </section>
            <hr class="cycle-dialog__divider" />
            <PartnerCycleProfileBlock
                :partner-id="scope.partnerId"
                :can-edit="canEdit"
                :reason="reason"
            />
            <MvNotice v-if="errorText" variant="error">{{ errorText }}</MvNotice>
            <div class="cycle-dialog__actions">
                <MvPermissionButton
                    :allowed="canEdit"
                    :reason="reason"
                    v-if="scope.existing"
                    variant="danger"
                    :disabled="dialog.busy.value"
                    data-testid="cycle-remove"
                    @click="remove"
                    >{{ t('cycleWindows.dialog.remove') }}</MvPermissionButton
                >
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvPermissionButton
                    :allowed="canEdit"
                    :reason="reason"
                    :disabled="!valid || dialog.busy.value"
                    data-testid="cycle-save"
                    @click="save"
                    >{{ t('cycleWindows.dialog.save') }}</MvPermissionButton
                >
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.cycle-dialog {
    display: grid;
    gap: var(--space-3);
}
.cycle-dialog__hint {
    margin: 0;
    color: var(--color-text-muted);
}
.cycle-dialog__spread {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-1);
}
.cycle-dialog__spread li {
    display: flex;
    justify-content: space-between;
}
.cycle-dialog__divider {
    width: 100%;
    margin: var(--space-2) 0;
    border: 0;
    border-top: 1px solid var(--app-nav-border);
}
.cycle-dialog__actions {
    padding-top: 16px;
    border-top: 1px solid var(--app-nav-border);
    display: flex;
    gap: var(--space-2);
    justify-content: flex-end;
}
</style>
