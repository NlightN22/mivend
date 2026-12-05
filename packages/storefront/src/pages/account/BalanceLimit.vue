<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { creditLevel } from '../../utils/creditLimit';
import { useCurrency } from '../../composables/useCurrency';
import { formatTotals } from './balanceFormat';
import { contractCreditLevel, contractDebtTotals, type BalanceRow } from './balanceView';
import type { BalanceContract } from './useBalance';

const props = defineProps<{
    warningPercent: number;
    used: number;
    total: number;
    available: number;
    percent: number;
    overdue: string;
    contracts: BalanceContract[];
    balances: BalanceRow[];
}>();

const { t } = useI18n();
const { formatCurrencyAmount } = useCurrency();
const dash = '—';
const totalLevel = computed(() => creditLevel(props.used, props.total, props.warningPercent));
const level = (contract: BalanceContract): string | null =>
    contractCreditLevel(contract, props.balances, props.warningPercent);
const days = (n: number | null | undefined): string => (n ? t('balance.days', n) : dash);
</script>

<template>
    <div class="bal-block">
        <div class="bal-block__head">
            <div>
                <h2 class="bal-block__title">{{ t('balance.limit.title') }}</h2>
                <div class="bal-block__sub">{{ t('balance.limit.sub') }}</div>
            </div>
        </div>

        <div class="bal-progress-wrap">
            <div class="bal-progress-head">
                <span>{{
                    t('balance.limit.usedOf', {
                        used: formatCurrencyAmount(used),
                        total: formatCurrencyAmount(total),
                    })
                }}</span>
                <span>{{ percent }}%</span>
            </div>
            <div class="bal-progress">
                <div
                    class="bal-progress__fill"
                    :class="totalLevel && `bal-progress__fill--${totalLevel}`"
                    :style="{ width: `${percent}%` }"
                ></div>
            </div>
            <div class="bal-progress-foot">
                <span>{{
                    t('balance.limit.available', { amount: formatCurrencyAmount(available) })
                }}</span>
                <span>{{ t('balance.limit.overdue', { amount: overdue }) }}</span>
            </div>
        </div>

        <div v-if="!contracts.length" class="bal-empty">{{ t('balance.limit.noContracts') }}</div>
        <div v-else class="bal-table">
            <div v-for="c in contracts" :key="c.id" class="bal-row bal-row--contract">
                <div class="bal-row__info">
                    <div class="bal-row__title">{{ c.name ?? t('balance.limit.unnamed') }}</div>
                </div>
                <div class="bal-cell">
                    <div class="bal-cell__label">{{ t('balance.cells.limit') }}</div>
                    <div class="bal-cell__value">
                        {{ c.creditLimit != null ? formatCurrencyAmount(c.creditLimit) : dash }}
                    </div>
                </div>
                <div class="bal-cell">
                    <div class="bal-cell__label">{{ t('balance.cells.debt') }}</div>
                    <div class="bal-cell__value">
                        {{ formatTotals(contractDebtTotals(c.id, balances)) }}
                    </div>
                </div>
                <div class="bal-cell">
                    <div class="bal-cell__label">{{ t('balance.cells.deferral') }}</div>
                    <div class="bal-cell__value">{{ days(c.paymentDelayDays) }}</div>
                </div>
                <div class="bal-cell">
                    <div class="bal-cell__label">{{ t('balance.cells.maxDebtDays') }}</div>
                    <div class="bal-cell__value">{{ days(c.debtDaysLimit) }}</div>
                </div>
                <span v-if="level(c) === 'exceeded'" class="bal-pill bal-pill--danger">{{
                    t('balance.status.exceeded')
                }}</span>
                <span v-else-if="level(c) === 'near'" class="bal-pill bal-pill--warning">{{
                    t('balance.status.nearlyUsed')
                }}</span>
                <span v-else class="bal-pill">{{ t('balance.status.active') }}</span>
            </div>
        </div>
    </div>
</template>

<style scoped src="./BalancePanels.css"></style>
