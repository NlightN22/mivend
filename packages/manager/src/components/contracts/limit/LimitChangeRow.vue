<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvEntityActionButton, MvFormField, MvInput } from '@mivend/ui-kit';
import type { LimitRow } from '../../../api/contractLimitRules';
import { formatDecimal } from '../contractFormat';

const props = defineProps<{
    title: string;
    currency: string;
    problems: string[];
    removable: boolean;
}>();
const row = defineModel<LimitRow>('row', { required: true });
defineEmits<{ remove: [] }>();
const { t } = useI18n();

const set = (field: 'limit' | 'days', value: string): void => {
    row.value = { ...row.value, [field]: value };
};
const err = (field: string): string | undefined =>
    props.problems.includes(field) ? t(`contracts.limit.problem.${field}`) : undefined;
</script>

<template>
    <section class="limit-row" :data-testid="`limit-row-${row.contractId}`">
        <header class="limit-row__head">
            <strong>{{ title }}</strong>
            <span class="limit-row__now">{{
                t('contracts.limit.now', {
                    limit: formatDecimal(row.currentLimit, currency),
                    days:
                        row.currentDays === null
                            ? '—'
                            : t(
                                  'contracts.terms.paymentDelayValue',
                                  { count: row.currentDays },
                                  row.currentDays,
                              ),
                })
            }}</span>
            <MvEntityActionButton
                v-if="removable"
                size="sm"
                action="remove"
                :label="t('contracts.limit.removeContract')"
                @click="$emit('remove')"
            />
        </header>
        <div class="limit-row__pair">
            <MvFormField :label="t('contracts.limit.newLimit', { currency })" :error="err('limit')">
                <MvInput
                    :model-value="row.limit"
                    inputmode="numeric"
                    :data-testid="`limit-amount-${row.contractId}`"
                    @update:model-value="set('limit', $event)"
                />
            </MvFormField>
            <MvFormField :label="t('contracts.limit.newDays')" :error="err('days')">
                <MvInput
                    :model-value="row.days"
                    inputmode="numeric"
                    :data-testid="`limit-days-${row.contractId}`"
                    @update:model-value="set('days', $event)"
                />
            </MvFormField>
        </div>
    </section>
</template>

<style scoped>
.limit-row {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.limit-row__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
}

.limit-row__now {
    flex: 1;
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.limit-row__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

@media (max-width: 800px) {
    .limit-row__pair {
        grid-template-columns: 1fr;
    }
}
</style>
