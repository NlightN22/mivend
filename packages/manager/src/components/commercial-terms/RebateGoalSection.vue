<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import type { RebateGoalMode } from '../../composables/useRebateGoal';
import { formatDate } from '../../i18n/format';
import type { CommitmentOption } from '../../utils/rebateCommitmentView';
import type { FieldView } from '../../utils/templateTerms';
import TemplateHint from './TemplateHint.vue';

const props = defineProps<{
    mode: RebateGoalMode;
    commitments: CommitmentOption[];
    chosen: CommitmentOption | null;
    commitmentUuid: string;
    amount: string;
    currency: string;
    loading: boolean;
    failed: boolean;
    fieldId: (field: string) => string;
    errorOf: (field: string) => string;
    goalRule: FieldView;
    commitmentRule: FieldView;
    goalHint: string;
}>();
const emit = defineEmits<{
    'update:mode': [mode: RebateGoalMode];
    'update:commitmentUuid': [uuid: string];
    'update:amount': [amount: string];
}>();
const { t } = useI18n();

const scopeText = (o: CommitmentOption): string =>
    o.scope === 'contract'
        ? t('rebatePages.goal.scope.contract')
        : `${t(`rebatePages.goal.scope.${o.scope}`)}${o.scopeName ? `: ${o.scopeName}` : ''}`;
const periodText = (o: CommitmentOption): string =>
    o.from && o.to ? `${formatDate(o.from)} – ${formatDate(o.to)}` : t('rebatePages.goal.noPeriod');
const unit = (o: CommitmentOption): string =>
    o.kind === 'amount' ? (o.currency ?? '') : t('rebatePages.goal.volumeUnit');

const fixedGoal = computed(
    () => (props.goalRule.locked || props.goalRule.hidden) && !!props.goalRule.value,
);
const allowed = computed(() => ({
    none: !(props.goalRule.required || props.commitmentRule.required || fixedGoal.value),
    commitment: !(props.commitmentRule.hidden || props.commitmentRule.locked || fixedGoal.value),
    amount: !props.goalRule.hidden,
}));
// The current mode stays listed, so the control never shows a blank choice.
const modeOptions = computed(() =>
    (['none', 'commitment', 'amount'] as const)
        .filter(value => allowed.value[value] || value === props.mode)
        .map(value => ({ value, label: t(`rebatePages.goal.mode.${value}`) })),
);
const commitmentOptions = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...props.commitments.map(o => ({
        value: o.uuid,
        label: `№ ${o.number} · ${o.counterparty} · ${scopeText(o)} · ${o.target} ${unit(o)}`,
    })),
]);
</script>

<template>
    <section
        v-if="allowed.commitment || allowed.amount"
        class="rebate-goal"
        data-testid="rebate-goal"
    >
        <MvFormField
            :id="fieldId('goal')"
            :label="t('rebatePages.goal.title')"
            :error="errorOf('goal')"
            :required="goalRule.required || commitmentRule.required"
        >
            <MvSelect
                :model-value="mode"
                :error="!!errorOf('goal')"
                :options="modeOptions"
                @update:model-value="emit('update:mode', $event as RebateGoalMode)"
            />
        </MvFormField>
        <template v-if="mode === 'commitment'">
            <MvNotice v-if="failed" variant="warning">{{
                t('rebatePages.goal.loadFailed')
            }}</MvNotice>
            <MvNotice v-else-if="!loading && commitments.length === 0" variant="info">{{
                t('rebatePages.goal.noCommitments')
            }}</MvNotice>
            <MvFormField :label="t('rebatePages.goal.commitment')">
                <MvSelect
                    :model-value="commitmentUuid"
                    :options="commitmentOptions"
                    :disabled="loading"
                    @update:model-value="emit('update:commitmentUuid', String($event))"
                />
            </MvFormField>
            <dl v-if="chosen" class="rebate-goal__facts" data-testid="rebate-goal-commitment">
                <dt>{{ t('rebatePages.goal.fromCommitment') }}</dt>
                <dd>
                    {{ chosen.counterparty }} · {{ periodText(chosen) }} · {{ scopeText(chosen) }} ·
                    {{ chosen.target }} {{ unit(chosen) }}
                </dd>
            </dl>
        </template>
        <MvFormField
            v-else-if="mode === 'amount'"
            :id="fieldId('goalAmount')"
            :label="t('rebatePages.goal.amount', { currency })"
            :error="errorOf('goalAmount')"
        >
            <MvInput
                :error="!!errorOf('goalAmount')"
                :model-value="amount"
                inputmode="decimal"
                :disabled="goalRule.locked"
                @update:model-value="emit('update:amount', String($event))"
            />
            <TemplateHint :text="goalHint" />
        </MvFormField>
    </section>
</template>

<style scoped>
.rebate-goal {
    display: grid;
    gap: 12px;
}

.rebate-goal__facts {
    margin: 0;
    font-size: 13px;
}

.rebate-goal__facts dt {
    color: var(--app-text-grey);
}

.rebate-goal__facts dd {
    margin: 2px 0 0;
}
</style>
