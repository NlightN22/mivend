<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import type { PartnerFinanceState } from '../../composables/usePartnerFinance';
import { formatDate, formatMoney } from '../../i18n/format';
import { counterpartyCardPath, counterpartySettlementsPath } from '../../utils/counterpartyCard';
import { useAuthStore } from '../../stores/auth';
import { limitFigure, otherCurrencies } from '../../utils/partnerFinanceView';
import OverdueBreakdownDialog from './OverdueBreakdownDialog.vue';
import OverdueFigure from './OverdueFigure.vue';

const canReadSettlements = useAuthStore().hasPermission('ReadSettlementDocument');
const shown = ref<{ id: string; name: string }[] | null>(null);
const props = defineProps<{ partnerId: string; state: PartnerFinanceState }>();
const { t } = useI18n();
const finance = computed(() => props.state.finance.value);
const currency = computed(() => finance.value?.limitCurrency ?? '');
const money = (minor: number | null | undefined, code = currency.value): string =>
    minor === null || minor === undefined ? '—' : formatMoney(minor, code);
</script>

<template>
    <MvPanel data-testid="partner-cp-finance">
        <h2 class="cp-finance__title">
            {{
                finance && !state.failed.value
                    ? t('partners.view.finance.counterparties.title', {
                          n: finance.counterpartiesVisible,
                      })
                    : t('partners.view.finance.counterparties.titlePlain')
            }}
        </h2>
        <MvSkeleton v-if="state.loading.value && !finance" />
        <MvNotice v-else-if="state.failed.value" variant="warning">{{
            t('partners.view.finance.counterparties.loadFailed')
        }}</MvNotice>
        <p v-else-if="!finance?.counterparties.length" class="cp-finance__muted">
            {{ t('partners.view.finance.counterparties.empty') }}
        </p>
        <div v-else class="cp-finance__table" role="table">
            <div class="cp-finance__row cp-finance__row--head" role="row" aria-hidden="true">
                <span>{{ t('partners.view.structure.columns.counterparty') }}</span>
                <span>{{ t('partners.view.finance.counterparties.balance') }}</span>
                <span>{{ t('partners.view.finance.counterparties.limit') }}</span>
                <span>{{ t('partners.view.finance.counterparties.used') }}</span>
                <span>{{ t('partners.view.finance.counterparties.debt') }}</span>
            </div>
            <div
                v-for="c in finance.counterparties"
                :key="c.counterpartyId"
                class="cp-finance__row"
                role="row"
                :data-testid="`cp-finance-${c.counterpartyId}`"
            >
                <span class="cp-finance__name-cell">
                    <RouterLink
                        :to="counterpartyCardPath(c.counterpartyId, partnerId)"
                        class="cp-finance__name"
                        >{{ c.name }}</RouterLink
                    >
                    <span class="cp-finance__muted"> {{ c.inn || '—' }}</span>
                    <RouterLink
                        v-if="canReadSettlements"
                        :to="counterpartySettlementsPath(c.counterpartyId, partnerId)"
                        class="cp-finance__name"
                        data-testid="cp-finance-settlements-link"
                        >{{ t('partners.counterparties.settlements') }}</RouterLink
                    >
                    <span
                        v-else
                        class="cp-finance__muted"
                        aria-disabled="true"
                        :title="t('partners.counterparties.settlementsNeedRight')"
                        data-testid="cp-finance-settlements-disabled"
                        >{{ t('partners.counterparties.settlements') }}</span
                    >
                    <MvStatusBadge v-if="!c.isActive" variant="neutral">{{
                        t('partners.view.finance.counterparties.inactive')
                    }}</MvStatusBadge>
                </span>
                <template v-if="c.hasData">
                    <span :data-label="t('partners.view.finance.counterparties.balance')">
                        {{ money(limitFigure(c, currency)?.balanceMinor ?? 0) }}
                    </span>
                    <span :data-label="t('partners.view.finance.counterparties.limit')">
                        {{ money(c.limitMinor) }}
                    </span>
                    <span :data-label="t('partners.view.finance.counterparties.used')">
                        {{ money(c.usedMinor) }}
                    </span>
                    <span :data-label="t('partners.view.finance.counterparties.debt')">
                        <OverdueFigure
                            :text="money(limitFigure(c, currency)?.overdueMinor ?? 0)"
                            :disabled="!limitFigure(c, currency)?.overdueMinor"
                            @open="shown = [{ id: c.counterpartyId, name: c.name }]"
                        />
                    </span>
                    <span
                        v-for="o in otherCurrencies(c, currency)"
                        :key="o.currency"
                        class="cp-finance__other cp-finance__muted"
                        >{{
                            t('partners.view.finance.counterparties.alsoIn', {
                                currency: o.currency,
                            })
                        }}: {{ money(o.balanceMinor, o.currency) }},
                        {{ t('partners.view.finance.counterparties.debt') }}
                        {{ money(o.overdueMinor, o.currency) }}</span
                    >
                    <span v-if="c.dataAsOf" class="cp-finance__other cp-finance__muted">{{
                        t('partners.view.finance.receivables.asOf', {
                            date: formatDate(c.dataAsOf),
                        })
                    }}</span>
                </template>
                <span v-else class="cp-finance__other cp-finance__muted" data-testid="cp-no-data">{{
                    t('partners.view.finance.counterparties.noData')
                }}</span>
            </div>
        </div>
        <OverdueBreakdownDialog v-if="shown" :counterparties="shown" @close="shown = null" />
    </MvPanel>
</template>

<style scoped>
.cp-finance__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.cp-finance__row {
    display: grid;
    grid-template-columns: minmax(180px, 2fr) repeat(4, minmax(0, 1fr));
    gap: 4px 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--app-border);
}

.cp-finance__row--head {
    padding-top: 0;
    padding-bottom: 6px;
    color: var(--app-text-grey);
    font-size: 13px;
    font-weight: 600;
}

.cp-finance__other {
    grid-column: 2 / -1;
}

.cp-finance__name-cell {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
}

.cp-finance__name {
    font-weight: 600;
    color: var(--app-nav-accent);
    text-decoration: none;
}

.cp-finance__muted {
    color: var(--app-text-grey);
    font-size: 13px;
}

@media (max-width: 800px) {
    .cp-finance__row--head {
        display: none;
    }

    .cp-finance__row {
        grid-template-columns: 1fr 1fr;
    }

    .cp-finance__name-cell,
    .cp-finance__other {
        grid-column: 1 / -1;
    }

    .cp-finance__row > span[data-label]::before {
        content: attr(data-label);
        display: block;
        color: var(--app-text-grey);
        font-size: 12px;
    }
}
</style>
