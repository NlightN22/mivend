<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { CommitmentView } from '../../api/contractCommitments';
import { FULFILMENT_VARIANTS, type FulfilmentKey } from '../../utils/commitmentFulfilment';
import { formatCommitmentValue, formatDay } from './contractFormat';

const props = defineProps<{ commitment: CommitmentView }>();
const { t, locale } = useI18n();

const figure = (value: string | null): string =>
    formatCommitmentValue(value, props.commitment.kind, props.commitment.currency ?? null);
const keyOf = (state: string): FulfilmentKey =>
    state in FULFILMENT_VARIANTS && state !== 'NONE' && state !== 'NO_DATA'
        ? (state as FulfilmentKey)
        : 'NO_DATA';
const percent = (ratio: string | null): string =>
    ratio === null ? '—' : `${Math.round(Number(ratio) * 100)}%`;
const monthLabel = (month: string): string =>
    new Intl.DateTimeFormat(locale.value, {
        month: 'long',
        year: 'numeric',
    }).format(new Date(`${month}T12:00:00`));
</script>

<template>
    <details v-if="commitment.cutoffs?.length" class="cutoffs" data-testid="cutoffs">
        <summary>{{ t('contracts.commitments.cutoffs.title') }}</summary>
        <table class="cutoffs__table">
            <thead>
                <tr>
                    <th>{{ t('contracts.commitments.cutoffs.month') }}</th>
                    <th>{{ t('contracts.commitments.cutoffs.state') }}</th>
                    <th>{{ t('contracts.commitments.cutoffs.plan') }}</th>
                    <th>{{ t('contracts.commitments.cutoffs.fact') }}</th>
                    <th>{{ t('contracts.commitments.cutoffs.percent') }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="row in commitment.cutoffs" :key="row.month" data-testid="cutoff-row">
                    <td>
                        {{ monthLabel(row.month) }}
                        <div class="cutoffs__day">
                            {{
                                t('contracts.commitments.cutoffs.day', {
                                    date: formatDay(row.cutoffDate),
                                })
                            }}
                        </div>
                    </td>
                    <td>
                        <MvStatusBadge :variant="FULFILMENT_VARIANTS[keyOf(row.state)]">{{
                            t(`contracts.commitments.fulfilment.state.${keyOf(row.state)}`)
                        }}</MvStatusBadge>
                    </td>
                    <td>{{ figure(row.planToDate) }}</td>
                    <td>{{ figure(row.consumed) }}</td>
                    <td>{{ percent(row.ratio) }}</td>
                </tr>
            </tbody>
        </table>
    </details>
</template>

<style scoped>
.cutoffs summary {
    cursor: pointer;
    font-weight: 600;
}

.cutoffs__table {
    width: 100%;
    margin-top: 8px;
    border-collapse: collapse;
    font-size: 14px;
}

.cutoffs__table th,
.cutoffs__table td {
    padding: 6px 8px;
    text-align: left;
    border-bottom: 1px solid var(--el-border-color);
}

.cutoffs__day {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

@media (max-width: 600px) {
    .cutoffs {
        overflow-x: auto;
    }
}
</style>
