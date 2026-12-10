<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvProgressBar } from '@mivend/ui-kit';
import { useLimitContext } from '../../../composables/useLimitContext';
import LimitTurnoverSeries from './LimitTurnoverSeries.vue';
import { formatDecimal } from '../contractFormat';

const props = defineProps<{ contractId: string }>();
const { t } = useI18n();
const { context, loading, failed } = useLimitContext(props.contractId);

const open = typeof window === 'undefined' || !window.matchMedia?.('(max-width: 800px)').matches;
const money = (value: number | null): string =>
    value === null ? '—' : formatDecimal(String(value), context.value?.currency ?? null);

const overdue = computed(() => {
    const c = context.value;
    if (!c || c.overdueAmount === null) return '—';
    if (c.overdueAmount === 0) return t('contracts.limit.picture.noOverdue');
    return t('contracts.limit.picture.overdueValue', {
        amount: money(c.overdueAmount),
        days: c.oldestOverdueDays ?? '—',
        count: c.overdueCount ?? '—',
    });
});
const limitUsed = computed(() => {
    const c = context.value;
    if (!c || c.limitUsedPercent === null) return t('contracts.limit.picture.noLimit');
    return t('contracts.limit.picture.limitUsedValue', {
        percent: c.limitUsedPercent,
        limit: money(c.currentLimit),
    });
});
const usedVariant = computed(() => {
    const percent = context.value?.limitUsedPercent ?? 0;
    return percent > 100 ? 'danger' : percent >= 80 ? 'warn' : 'normal';
});
const dynamics = computed(() => {
    const c = context.value;
    if (!c || c.turnoverLast30Days === null || c.turnoverPrev30Days === null) return null;
    const max = Math.max(c.turnoverLast30Days, c.turnoverPrev30Days);
    return max > 0 ? { max, prev: c.turnoverPrev30Days, last: c.turnoverLast30Days } : null;
});
</script>

<template>
    <details class="picture" :open="open" data-testid="limit-picture">
        <summary class="picture__title">{{ t('contracts.limit.picture.title') }}</summary>
        <p v-if="loading" class="picture__hint">{{ t('contracts.limit.picture.loading') }}</p>
        <MvNotice v-else-if="failed || !context" variant="warning">{{
            t('contracts.limit.picture.failed')
        }}</MvNotice>
        <template v-else>
            <p class="picture__hint">{{ t('contracts.limit.picture.hint') }}</p>
            <dl class="picture__grid">
                <div>
                    <dt>{{ t('contracts.limit.picture.debt') }}</dt>
                    <dd data-testid="picture-debt">{{ money(context.currentDebt) }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.limit.picture.overdue') }}</dt>
                    <dd data-testid="picture-overdue">{{ overdue }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.limit.picture.turnover') }}</dt>
                    <dd data-testid="picture-turnover">{{ money(context.turnover12m) }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.limit.picture.averageCheck') }}</dt>
                    <dd data-testid="picture-check">{{ money(context.averageCheck) }}</dd>
                </div>
            </dl>
            <div class="picture__used" data-testid="picture-used">
                <span class="picture__label">{{ t('contracts.limit.picture.limitUsed') }}</span>
                <strong>{{ limitUsed }}</strong>
                <MvProgressBar
                    v-if="context.limitUsedPercent !== null"
                    :value="context.limitUsedPercent"
                    :max="100"
                    :variant="usedVariant"
                />
                <span v-if="context.openDeferredOrders" class="picture__hint">{{
                    t('contracts.limit.picture.openDeferred', {
                        amount: money(context.openDeferredOrders),
                    })
                }}</span>
            </div>
            <div v-if="dynamics" class="picture__dynamics" data-testid="picture-dynamics">
                <span class="picture__label">{{ t('contracts.limit.picture.dynamics') }}</span>
                <MvProgressBar
                    :value="dynamics.prev"
                    :max="dynamics.max"
                    :label="`${t('contracts.limit.picture.prev30')}: ${money(dynamics.prev)}`"
                />
                <MvProgressBar
                    :value="dynamics.last"
                    :max="dynamics.max"
                    :label="`${t('contracts.limit.picture.last30')}: ${money(dynamics.last)}`"
                />
            </div>
            <LimitTurnoverSeries
                :series="context.turnoverSeries ?? null"
                :currency="context.currency"
            />
        </template>
    </details>
</template>

<style scoped>
.picture {
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 10px 12px;
    font-size: 14px;
}

.picture__title {
    cursor: pointer;
    font-weight: 600;
}

.picture__hint,
.picture__label {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.picture__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 16px;
    margin: 10px 0;
}

.picture__grid dt {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.picture__grid dd {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.picture__used,
.picture__dynamics {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 8px;
}

@media (max-width: 800px) {
    .picture__grid {
        grid-template-columns: 1fr;
    }
}
</style>
