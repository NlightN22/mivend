<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { formatDate } from '../../../i18n/format';
import type { CommitmentView } from '../../../api/contractCommitments';
import { fulfilmentView } from '../../../utils/commitmentFulfilment';
import { formatDay, formatDecimal } from '../contractFormat';

const props = defineProps<{ commitment: CommitmentView }>();
const { t } = useI18n();

const fact = computed(() => props.commitment.fulfilment ?? null);
const money = computed(() =>
    props.commitment.kind === 'amount' ? props.commitment.currency : null,
);
const percent = computed(() => fulfilmentView(fact.value).percent);
const period = computed(() =>
    props.commitment.effectiveFrom && props.commitment.effectiveTo
        ? `${formatDay(props.commitment.effectiveFrom)} — ${formatDay(props.commitment.effectiveTo)}`
        : t('contracts.commitments.wholeTerm'),
);
const evaluated = computed(() =>
    fact.value ? formatDate(new Date(String(fact.value.evaluatedAt))) : '—',
);
</script>

<template>
    <MvPanel :title="t('commitmentDecision.figures.title')">
        <dl class="figures" data-testid="decision-figures">
            <div>
                <dt>{{ t('commitmentDecision.figures.target') }}</dt>
                <dd>{{ formatDecimal(commitment.target, money) }}</dd>
            </div>
            <div>
                <dt>{{ t('commitmentDecision.figures.planToDate') }}</dt>
                <dd>{{ formatDecimal(fact?.planToDate ?? null, money) }}</dd>
            </div>
            <div>
                <dt>{{ t('commitmentDecision.figures.consumed') }}</dt>
                <dd>{{ formatDecimal(fact?.consumed ?? null, money) }}</dd>
            </div>
            <div>
                <dt>{{ t('commitmentDecision.figures.percent') }}</dt>
                <dd data-testid="decision-percent">{{ percent === null ? '—' : `${percent}%` }}</dd>
            </div>
            <div>
                <dt>{{ t('commitmentDecision.figures.requiredPace') }}</dt>
                <dd>{{ formatDecimal(fact?.paceRequired ?? null, money) }}</dd>
            </div>
            <div>
                <dt>{{ t('commitmentDecision.figures.actualPace') }}</dt>
                <dd>{{ formatDecimal(fact?.paceActual ?? null, money) }}</dd>
            </div>
            <div>
                <dt>{{ t('commitmentDecision.figures.period') }}</dt>
                <dd>{{ period }}</dd>
            </div>
            <div>
                <dt>{{ t('commitmentDecision.figures.evaluated') }}</dt>
                <dd>{{ evaluated }}</dd>
            </div>
        </dl>
    </MvPanel>
</template>

<style scoped>
.figures {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px 20px;
    margin: 0;
}

.figures dt {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.figures dd {
    margin: 2px 0 0;
    font-weight: 600;
    color: var(--el-text-color-primary);
}
</style>
