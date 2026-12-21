<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import type { RebateGoalMode } from '../../composables/useRebateGoal';
import { formatDate, formatKilograms, formatMoney } from '../../i18n/format';
import type { CommitmentOption } from '../../utils/rebateCommitmentView';
import type { FieldView } from '../../utils/templateTerms';
import TemplateHint from './TemplateHint.vue';

const props = defineProps<{
    mode: RebateGoalMode;
    // A fulfilment rebate is judged by the commitment itself.
    commitmentOnly?: boolean;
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
const periodText = (o: CommitmentOption): string => `${formatDate(o.from)} – ${formatDate(o.to)}`;
const targetText = (o: CommitmentOption): string =>
    o.kind === 'weight'
        ? formatKilograms(Number(o.target))
        : formatMoney(Math.round(Number(o.target) * 100), o.currency);
const offered = computed(() =>
    props.commitments.filter(o =>
        props.commitmentOnly
            ? o.kind === 'weight' || o.currency === props.currency
            : o.kind === 'amount',
    ),
);

const fixedGoal = computed(
    () => (props.goalRule.locked || props.goalRule.hidden) && !!props.goalRule.value,
);
const allowed = computed(() =>
    props.commitmentOnly
        ? { none: false, commitment: true, amount: false }
        : {
              none: !(props.goalRule.required || props.commitmentRule.required || fixedGoal.value),
              commitment: !(
                  props.commitmentRule.hidden ||
                  props.commitmentRule.locked ||
                  fixedGoal.value
              ),
              amount: !props.goalRule.hidden,
          },
);
// The current mode stays listed, so the control never shows a blank choice.
const modeOptions = computed(() =>
    (['none', 'commitment', 'amount'] as const)
        .filter(value => allowed.value[value] || value === props.mode)
        .map(value => ({ value, label: t(`rebatePages.goal.mode.${value}`) })),
);
const commitmentOptions = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...offered.value.map(o => ({
        value: o.uuid,
        label: `№ ${o.number} · ${scopeText(o)} · ${periodText(o)} · ${targetText(o)}`,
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
            v-if="!commitmentOnly"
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
            <MvNotice v-else-if="!loading && offered.length === 0" variant="info">{{
                t('rebatePages.goal.noCommitments')
            }}</MvNotice>
            <MvFormField
                :id="commitmentOnly ? fieldId('goal') : undefined"
                :label="
                    commitmentOnly
                        ? t('rebateFulfilment.commitment')
                        : t('rebatePages.goal.commitment')
                "
                :error="commitmentOnly ? errorOf('goal') : ''"
                :required="commitmentOnly"
            >
                <MvSelect
                    :error="commitmentOnly && !!errorOf('goal')"
                    :model-value="commitmentUuid"
                    :options="commitmentOptions"
                    :disabled="loading"
                    @update:model-value="emit('update:commitmentUuid', String($event))"
                />
            </MvFormField>
            <dl v-if="chosen" class="rebate-goal__facts" data-testid="rebate-goal-commitment">
                <dt>{{ t('rebatePages.goal.fromCommitment') }}</dt>
                <dd>
                    № {{ chosen.number }} · {{ periodText(chosen) }} · {{ scopeText(chosen) }} ·
                    {{ targetText(chosen) }}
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
