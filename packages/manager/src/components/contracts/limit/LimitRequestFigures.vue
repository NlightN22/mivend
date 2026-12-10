<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { toAlphaCurrency } from 'shared/src/currency-code';
import type { LimitChangeRequestView } from '../../../api/contractLimitChange';
import { formatDecimal } from '../contractFormat';

const props = defineProps<{ request: LimitChangeRequestView }>();
const { t } = useI18n();
const currency = computed(() => toAlphaCurrency(props.request.currency));

type Line = LimitChangeRequestView['lines'][number];
const money = (n: number | null): string =>
    n === null ? '—' : formatDecimal(String(n), currency.value);

// Figures are null without the credit right: the whole line is then left out, never shown as zero.
const visible = computed(() =>
    props.request.lines.filter(l => l.currentLimit !== null || l.currentDebtDays !== null),
);
const limitText = (l: Line): string | null =>
    l.currentLimit === l.requestedLimit
        ? null
        : t('contracts.limit.figure.limit', {
              from: money(l.currentLimit),
              to: money(l.requestedLimit),
          });
const daysText = (l: Line): string | null =>
    l.currentDebtDays === l.requestedDebtDays
        ? null
        : t('contracts.limit.figure.days', {
              from: l.currentDebtDays ?? '—',
              to: l.requestedDebtDays ?? '—',
          });
</script>

<template>
    <ul v-if="visible.length" class="figures">
        <li v-for="l in visible" :key="l.subjectId">
            <span class="figures__name">{{
                l.level === 'counterparty' ? t('contracts.limit.figure.total') : l.name
            }}</span>
            <span v-if="limitText(l)">{{ limitText(l) }}</span>
            <span v-if="daysText(l)">{{ daysText(l) }}</span>
        </li>
    </ul>
</template>

<style scoped>
.figures {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
    font-size: 14px;
}

.figures li {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
}

.figures__name {
    color: var(--el-text-color-secondary);
}
</style>
