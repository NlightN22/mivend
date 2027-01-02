<script setup lang="ts">
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
    MvSkeleton,
} from '@mivend/ui-kit';
import { useAllocationDialog } from '../../composables/useAllocationDialog';
import { useLineAmounts } from '../../composables/useLineAmounts';
import { ALLOCATION_METHODS } from '../../api/salesPlanAllocation';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import type { SalesPlanLine } from '../../api/salesPlans';

const props = defineProps<{ versionId: string; parent: SalesPlanLine; weight?: boolean }>();
const emit = defineEmits<{ close: []; saved: [] }>();

const { t } = useI18n();
const amounts = useLineAmounts(
    () => false,
    () => props.weight ?? false,
);
const formatMinorExact = amounts.show;
const dialog = useAllocationDialog(props.versionId, props.parent, props.weight ?? false);
onMounted(() => void dialog.load());

const methodOptions = computed(() =>
    ALLOCATION_METHODS.map(value => ({ value, label: t(`salesAllocation.method.${value}`) })),
);
const basisOptions = computed(() => [
    { value: '', label: t('salesAllocation.basis.plan') },
    { value: 'orders', label: t('salesAllocation.basis.orders') },
    { value: 'sales', label: t('salesAllocation.basis.sales') },
]);
const KNOWN = [
    'ALLOCATION_STALE',
    'HISTORY_UNAVAILABLE',
    'NO_BASIS',
    'NO_CHILDREN',
    'RESERVE_NOT_ALLOWED',
    'RESERVE_EXCEEDS_AMOUNT',
    'MANUAL_EXCEEDS_AMOUNT',
    'INVALID_WEIGHT',
    'METRIC_NOT_ADDITIVE',
    'INVALID_INPUT',
];
const errorText = computed(() => {
    const code = dialog.errorCode.value;
    if (!code) return '';
    const base = t(`salesAllocation.error.${KNOWN.includes(code) ? code : 'UNKNOWN'}`);
    return code === 'HISTORY_UNAVAILABLE'
        ? `${base} ${t(factReasonKey(dialog.errorReason.value))}`
        : base;
});
const share = (amount: number): string => {
    const total = Number(dialog.preview.value?.amount ?? 0);
    return total > 0 ? `${((amount / total) * 100).toFixed(1)}%` : '—';
};

async function save(): Promise<void> {
    if (await dialog.apply()) emit('saved');
}
</script>

<template>
    <MvModal
        :title="t('salesAllocation.title', { name: subjectLabel(parent) })"
        @close="emit('close')"
    >
        <MvSkeleton v-if="dialog.loading.value" />
        <div v-else class="allocation">
            <p class="allocation__total">
                {{
                    t('salesAllocation.total', { amount: formatMinorExact(Number(parent.amount)) })
                }}
            </p>
            <MvFormField :label="t('salesAllocation.methodLabel')">
                <MvSelect
                    v-model="dialog.method.value"
                    :options="methodOptions"
                    @update:model-value="dialog.invalidate()"
                />
            </MvFormField>
            <p class="allocation__hint">{{ t(`salesAllocation.hint.${dialog.method.value}`) }}</p>
            <div v-if="dialog.method.value === 'history' || dialog.method.value === 'seasonality'">
                <MvFormField :label="t('salesAllocation.basisLabel')">
                    <MvSelect
                        v-model="dialog.basis.value"
                        :options="basisOptions"
                        @update:model-value="dialog.invalidate()"
                    />
                </MvFormField>
            </div>
            <div v-if="dialog.needsPeriod.value" class="allocation__period">
                <MvFormField :label="t('salesAllocation.from')">
                    <MvDateField
                        v-model="dialog.from.value"
                        @update:model-value="dialog.invalidate()"
                    />
                </MvFormField>
                <MvFormField :label="t('salesAllocation.to')">
                    <MvDateField
                        v-model="dialog.to.value"
                        @update:model-value="dialog.invalidate()"
                    />
                </MvFormField>
            </div>
            <ul v-if="dialog.needsFigures.value" class="allocation__rows">
                <li v-for="child in dialog.children.value" :key="child.id" class="allocation__row">
                    <span class="allocation__name">{{ subjectLabel(child) }}</span>
                    <MvInput
                        class="allocation__figure"
                        size="sm"
                        inputmode="numeric"
                        :placeholder="
                            t(
                                dialog.method.value === 'manual'
                                    ? 'salesAllocation.amountPlaceholder'
                                    : 'salesAllocation.weightPlaceholder',
                            )
                        "
                        :model-value="dialog.typed.value[child.id] ?? ''"
                        @update:model-value="
                            dialog.typed.value[child.id] = $event;
                            dialog.invalidate();
                        "
                    />
                </li>
            </ul>
            <MvFormField :label="t('salesAllocation.reserveLabel')">
                <MvInput
                    v-model="dialog.reserve.value"
                    size="sm"
                    inputmode="numeric"
                    :placeholder="t('salesAllocation.reservePlaceholder')"
                    @update:model-value="dialog.invalidate()"
                />
            </MvFormField>
            <MvNotice v-if="errorText" variant="warning">{{ errorText }}</MvNotice>
            <div v-if="dialog.preview.value" class="allocation__preview">
                <table class="allocation__table">
                    <thead>
                        <tr>
                            <th>{{ t('salesAllocation.col.subject') }}</th>
                            <th class="allocation__num">{{ t('salesAllocation.col.current') }}</th>
                            <th class="allocation__num">{{ t('salesAllocation.col.proposed') }}</th>
                            <th class="allocation__num">{{ t('salesAllocation.col.share') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in dialog.preview.value.rows" :key="row.lineId">
                            <td>{{ subjectLabel(row) }}</td>
                            <td class="allocation__num">
                                {{ formatMinorExact(Number(row.currentAmount)) }}
                            </td>
                            <td class="allocation__num">
                                {{ formatMinorExact(Number(row.proposedAmount)) }}
                            </td>
                            <td class="allocation__num">{{ share(Number(row.proposedAmount)) }}</td>
                        </tr>
                        <tr>
                            <td>{{ t('salesAllocation.reserveRow') }}</td>
                            <td class="allocation__num">—</td>
                            <td class="allocation__num">
                                {{ formatMinorExact(Number(dialog.preview.value.reserveAmount)) }}
                            </td>
                            <td class="allocation__num">
                                {{ share(Number(dialog.preview.value.reserveAmount)) }}
                            </td>
                        </tr>
                    </tbody>
                </table>
                <MvNotice v-if="Number(dialog.preview.value.remainder) !== 0" variant="warning">{{
                    t('salesAllocation.remainder', {
                        amount: formatMinorExact(Number(dialog.preview.value.remainder)),
                    })
                }}</MvNotice>
            </div>
            <div class="allocation__actions">
                <MvButton variant="ghost" @click="emit('close')">{{ t('common.cancel') }}</MvButton>
                <MvButton variant="secondary" :loading="dialog.busy.value" @click="dialog.run()">{{
                    t('salesAllocation.preview')
                }}</MvButton>
                <MvButton
                    :disabled="!dialog.preview.value"
                    :loading="dialog.busy.value"
                    @click="save"
                    >{{ t('salesAllocation.apply') }}</MvButton
                >
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.allocation {
    display: flex;
    flex-direction: column;
    gap: 12px;
}
.allocation__total {
    margin: 0;
    font-weight: 600;
    color: var(--app-text-deep);
}
.allocation__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
.allocation__period {
    display: flex;
    gap: 8px;
}
.allocation__rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
}
.allocation__row {
    display: flex;
    align-items: center;
    gap: 8px;
}
.allocation__name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}
.allocation__figure {
    flex: none;
    width: 120px;
}
.allocation__preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-x: auto;
}
.allocation__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    color: var(--app-text-body2);
}
.allocation__table th,
.allocation__table td {
    padding: 6px 4px;
    text-align: left;
    border-bottom: 1px solid var(--app-nav-border);
}
.allocation__num {
    text-align: right !important;
    white-space: nowrap;
}
.allocation__actions {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
}
</style>
