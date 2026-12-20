<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import { useRebateCommitments } from '../../composables/useRebateCommitments';
import { formatDate, formatMoney } from '../../i18n/format';

const props = defineProps<{
    goalKind: string;
    partnerId: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    amount: string;
    commitmentUuid: string;
}>();
const emit = defineEmits<{
    'update:amount': [amount: string];
    'update:commitmentUuid': [uuid: string];
}>();
const { t } = useI18n();
const needsCommitment = computed(() => props.goalKind === 'commitment');
const { options, loading, failed } = useRebateCommitments(
    computed(() => (needsCommitment.value ? props.partnerId : null)),
);
// The server takes only a commitment of the program currency and period.
const fitting = computed(() =>
    options.value.filter(
        o =>
            o.currency === props.currency && o.from === props.periodFrom && o.to === props.periodTo,
    ),
);
const choices = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...fitting.value.map(o => ({
        value: o.uuid,
        label: `№ ${o.number} · ${formatDate(o.from)} – ${formatDate(o.to)} · ${formatMoney(
            Math.round(Number(o.target) * 100),
            o.currency,
        )}`,
    })),
]);
</script>

<template>
    <template v-if="needsCommitment">
        <MvNotice v-if="failed" variant="warning">{{ t('rebatePages.goal.loadFailed') }}</MvNotice>
        <MvNotice v-else-if="!loading && fitting.length === 0" variant="info">{{
            t('rebatePages.goal.noCommitments')
        }}</MvNotice>
        <MvFormField :label="t('rebatePages.goal.commitment')">
            <MvSelect
                :model-value="commitmentUuid"
                :options="choices"
                :disabled="loading"
                data-testid="join-goal-commitment"
                @update:model-value="emit('update:commitmentUuid', String($event))"
            />
        </MvFormField>
    </template>
    <MvFormField
        v-else-if="goalKind === 'agreed'"
        :label="t('rebatePages.goal.amount', { currency })"
    >
        <MvInput
            :model-value="amount"
            inputmode="decimal"
            data-testid="join-goal-amount"
            @update:model-value="emit('update:amount', String($event))"
        />
    </MvFormField>
</template>
