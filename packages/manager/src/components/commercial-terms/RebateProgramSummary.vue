<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { RebateProgram, RebateProgramTemplate } from '../../api/rebateProgram';
import { formatDate, formatMoney } from '../../i18n/format';
import { REBATE_STATUS_VARIANT } from '../../utils/rebateView';
import { codeLabel } from '../../utils/rebateProgramView';
import RebateRewardTerms from './RebateRewardTerms.vue';

const props = defineProps<{
    program: RebateProgram;
    templates: RebateProgramTemplate[];
    scopeVersion: number | null;
}>();
const { t, te } = useI18n();
const label = (prefix: string, code: string): string => codeLabel(t, te, prefix, code);
const money = (minor: number | null): string =>
    minor === null
        ? t('commercialTerms.programs.form.noLimit')
        : formatMoney(minor, props.program.currency);
const template = props.templates.find(x => x.uuid === props.program.templateUuid);
</script>

<template>
    <p v-if="program.status !== 'draft'" data-testid="program-locked">
        {{ t('commercialTerms.programs.scope.locked') }}
    </p>
    <dl class="program-summary" data-testid="program-summary">
        <dt>{{ t('commercialTerms.programs.columns.status') }}</dt>
        <dd>
            <MvStatusBadge :variant="REBATE_STATUS_VARIANT[program.status] ?? 'neutral'">{{
                label('partners.rebate.status', program.status)
            }}</MvStatusBadge>
        </dd>
        <dt>{{ t('commercialTerms.programs.form.template') }}</dt>
        <dd>
            {{
                template
                    ? (template.name ??
                      label('commercialTerms.programs.templateNames', template.key))
                    : '—'
            }}
        </dd>
        <dt>{{ t('commercialTerms.programs.columns.period') }}</dt>
        <dd>{{ formatDate(program.periodFrom) }} – {{ formatDate(program.periodTo) }}</dd>
        <dt>{{ t('partners.rebate.form.metric') }}</dt>
        <dd>{{ label('partners.rebate.metric', program.metric) }}</dd>
        <dt>{{ t('partners.rebate.form.interval') }}</dt>
        <dd>{{ label('partners.rebate.interval', program.settlementInterval) }}</dd>
        <dt>{{ t('commercialTerms.programs.form.limitEach') }}</dt>
        <dd>{{ money(program.limitPerParticipant) }}</dd>
        <dt>{{ t('commercialTerms.programs.form.limitProgram') }}</dt>
        <dd>{{ money(program.limitProgram) }}</dd>
        <dt>{{ t('commercialTerms.programs.form.goalKind') }}</dt>
        <dd>
            {{ label('commercialTerms.programs.goalKind', program.goalKind) }}
            <template v-if="program.goalAmount !== null"
                >· {{ formatMoney(program.goalAmount, program.currency) }}</template
            >
        </dd>
        <dt>{{ t('commercialTerms.programs.form.budgetPolicy') }}</dt>
        <dd>{{ label('commercialTerms.programs.budgetPolicy', program.budgetPolicy) }}</dd>
        <dt>{{ t('commercialTerms.programs.acceptance.summaryLabel') }}</dt>
        <dd data-testid="program-acceptance-summary">
            {{
                program.requiresAcceptance
                    ? t('commercialTerms.programs.acceptance.summaryRequired', {
                          version: program.termsVersion,
                      })
                    : t('commercialTerms.programs.acceptance.summaryNotRequired')
            }}
        </dd>
        <dt>{{ t('commercialTerms.programs.scope.title') }}</dt>
        <dd data-testid="program-scope">
            {{
                scopeVersion === null
                    ? t('commercialTerms.programs.scope.notSet')
                    : t('commercialTerms.programs.scope.set', { version: scopeVersion })
            }}
        </dd>
    </dl>
    <RebateRewardTerms
        :assortment="program.assortment"
        :growth="program.growth"
        :scale="program.scale"
        :metric="program.metric"
        :currency="program.currency"
        :current-step="null"
    />
</template>

<style scoped>
.program-summary {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 24px;
    margin: 0 0 16px;
}

.program-summary dt {
    color: var(--app-text-grey);
}

.program-summary dd {
    margin: 0;
}

@media (max-width: 640px) {
    .program-summary {
        grid-template-columns: minmax(0, 1fr);
        gap: 2px;
    }

    .program-summary dd {
        margin-bottom: 8px;
    }
}
</style>
