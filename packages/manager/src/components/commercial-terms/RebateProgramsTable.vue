<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { RebateProgram, RebateProgramTemplate } from '../../api/rebateProgram';
import { formatDate } from '../../i18n/format';
import { REBATE_STATUS_VARIANT } from '../../utils/rebateView';
import { codeLabel } from '../../utils/rebateProgramView';

const props = defineProps<{ items: RebateProgram[]; templates: RebateProgramTemplate[] }>();
const { t, te } = useI18n();

const label = (prefix: string, code: string): string => codeLabel(t, te, prefix, code);
const templateName = (uuid: string): string => {
    const tpl = props.templates.find(x => x.uuid === uuid);
    return tpl ? label('commercialTerms.programs.templateNames', tpl.key) : '—';
};
</script>

<template>
    <div class="programs-table__scroll">
        <table class="programs-table" data-testid="rebate-programs-table">
            <thead>
                <tr>
                    <th>{{ t('commercialTerms.programs.columns.number') }}</th>
                    <th>{{ t('commercialTerms.programs.columns.status') }}</th>
                    <th>{{ t('commercialTerms.programs.columns.period') }}</th>
                    <th>{{ t('commercialTerms.programs.columns.template') }}</th>
                    <th>{{ t('commercialTerms.programs.columns.interval') }}</th>
                    <th>{{ t('commercialTerms.programs.columns.budgetPolicy') }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="p in items" :key="p.uuid">
                    <td>
                        <RouterLink :to="`/commercial-terms/rebate-programs/${p.uuid}`">
                            № {{ p.number }}
                        </RouterLink>
                    </td>
                    <td>
                        <MvStatusBadge :variant="REBATE_STATUS_VARIANT[p.status] ?? 'neutral'">{{
                            label('partners.rebate.status', p.status)
                        }}</MvStatusBadge>
                    </td>
                    <td>{{ formatDate(p.periodFrom) }} – {{ formatDate(p.periodTo) }}</td>
                    <td>{{ templateName(p.templateUuid) }}</td>
                    <td>{{ label('partners.rebate.interval', p.settlementInterval) }}</td>
                    <td>{{ label('commercialTerms.programs.budgetPolicy', p.budgetPolicy) }}</td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<style scoped>
.programs-table__scroll {
    overflow-x: auto;
}

.programs-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
}

.programs-table th,
.programs-table td {
    padding: 10px 16px 10px 0;
    text-align: left;
    white-space: nowrap;
}

.programs-table th {
    font-weight: 500;
    color: var(--app-text-grey);
}
</style>
