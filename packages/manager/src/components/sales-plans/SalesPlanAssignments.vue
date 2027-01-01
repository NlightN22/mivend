<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel, MvPermissionButton, MvSkeleton } from '@mivend/ui-kit';
import {
    useCompanyAssignments,
    type AssignmentMetric,
} from '../../composables/useCompanyAssignments';
import UnitInput from '../UnitInput.vue';
import { useCurrency } from '../../composables/useCurrency';
import { isSummableKpi, kpiUnitSuffix } from '../../utils/salesPlanKpiAmount';
import { assignmentKey } from '../../utils/companyAssignments';
import { metricLabel } from '../../utils/salesPlanMetric';

const props = defineProps<{
    versionId: string;
    month: string;
    kpis: {
        code: string;
        name: string;
        unit: string;
        additive: boolean;
        count?: { countingUnit: string } | null;
    }[];
    // A draft the caller may change; otherwise the table is read-only.
    editable: boolean;
    approved: boolean;
}>();

const { t } = useI18n();
const { currencySymbol } = useCurrency();
const metrics = computed<AssignmentMetric[]>(() =>
    props.kpis.filter(isSummableKpi).map(k => ({ code: k.code, unit: k.unit, count: k.count })),
);
const suffixOf = (m: AssignmentMetric): string =>
    kpiUnitSuffix(m, {
        currency: currencySymbol(),
        kg: t('salesPlanCount.kg'),
        partners: t('salesPlanCount.partners'),
        points: t('salesPlanCount.pointsUnit'),
    });
const nameOf = (code: string): string => {
    const kpi = props.kpis.find(k => k.code === code);
    return metricLabel(code, kpi?.name ?? code);
};
const emit = defineEmits<{ saved: [] }>();
const isCount = (m: AssignmentMetric): boolean => m.unit === 'count';
const state = useCompanyAssignments(
    () => props.versionId,
    () => props.month,
    metrics,
);
async function save(): Promise<void> {
    await state.save();
    if (!state.saveFailed.value && !state.badAmount.value) emit('saved');
}
const reason = computed(() =>
    props.approved
        ? t('salesPlansChain.assignments.approvedReason')
        : t('salesPlansChain.assignments.noRight'),
);
</script>

<template>
    <MvPanel :title="t('salesPlansChain.assignments.title')">
        <p class="assignments__hint">{{ t('salesPlansChain.assignments.hint') }}</p>
        <MvSkeleton v-if="state.loading.value" />
        <MvNotice v-else-if="state.failed.value" variant="warning">{{
            t('salesPlansChain.assignments.loadFailed')
        }}</MvNotice>
        <template v-else>
            <MvNotice v-if="state.truncated.value" variant="info">{{
                t('salesPlansChain.assignments.truncated', {
                    count: state.territories.value.length,
                })
            }}</MvNotice>
            <MvNotice v-if="state.badAmount.value" variant="warning">{{
                t('salesPlansChain.assignments.badAmount')
            }}</MvNotice>
            <MvNotice v-if="state.saveFailed.value" variant="warning">{{
                t('salesPlansChain.assignments.saveFailed')
            }}</MvNotice>
            <div class="assignments__scroll">
                <table class="assignments__table">
                    <thead>
                        <tr>
                            <th>{{ t('salesPlansChain.assignments.territory') }}</th>
                            <th>{{ t('salesPlansChain.assignments.head') }}</th>
                            <th v-for="m in metrics" :key="m.code" class="assignments__num">
                                {{ nameOf(m.code) }}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in state.territories.value" :key="row.id">
                            <td>{{ row.name }}</td>
                            <td>{{ row.headName ?? '—' }}</td>
                            <td v-for="m in metrics" :key="m.code" class="assignments__num">
                                <UnitInput
                                    v-if="editable"
                                    v-model="state.typed.value[assignmentKey(row.id, m.code)]"
                                    size="sm"
                                    :unit="suffixOf(m)"
                                    :aria-label="`${row.name}, ${nameOf(m.code)}`"
                                />
                                <template v-else>{{
                                    state.typed.value[assignmentKey(row.id, m.code)] || '—'
                                }}</template>
                            </td>
                        </tr>
                    </tbody>
                    <tfoot>
                        <tr>
                            <th colspan="2">{{ t('salesPlansChain.assignments.assigned') }}</th>
                            <td v-for="m in metrics" :key="m.code" class="assignments__num">
                                {{ isCount(m) ? '—' : state.show(m.code, state.assigned(m.code)) }}
                            </td>
                        </tr>
                        <tr>
                            <th colspan="2">{{ t('salesPlansChain.assignments.notAssigned') }}</th>
                            <td v-for="m in metrics" :key="m.code" class="assignments__num">
                                {{
                                    isCount(m) || state.notAssigned(m.code) === null
                                        ? '—'
                                        : state.show(m.code, state.notAssigned(m.code) as number)
                                }}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            <p v-if="!state.territories.value.length" class="assignments__hint">
                {{ t('salesPlansChain.assignments.empty') }}
            </p>
            <div class="assignments__actions">
                <MvPermissionButton
                    :allowed="editable"
                    :reason="reason"
                    :disabled="state.saving.value"
                    @click="save"
                    >{{ t('salesPlansChain.assignments.save') }}</MvPermissionButton
                >
            </div>
        </template>
    </MvPanel>
</template>

<style scoped>
.assignments__hint {
    margin: 0 0 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
.assignments__scroll {
    overflow-x: auto;
}
.assignments__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    color: var(--app-text-body2);
}
.assignments__table th {
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: 600;
}
.assignments__table tfoot th {
    color: var(--app-text-body2);
    font-size: 13px;
    font-weight: 500;
}
.assignments__table th,
.assignments__table td {
    padding: 6px 8px;
    border-bottom: 1px solid var(--app-nav-border);
    text-align: left;
}
.assignments__table .assignments__num {
    text-align: right;
    white-space: nowrap;
}
.assignments__actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
}
</style>
