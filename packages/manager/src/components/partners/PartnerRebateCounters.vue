<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvKpiCard, MvKpiCarousel } from '@mivend/ui-kit';
import { formatMoney } from '../../i18n/format';
import type { PartnerRebateCard } from '../../api/partnerRebateCard';
import { cardTotals, type MoneyByCurrency } from '../../utils/partnerRebateCard';

const props = defineProps<{ card: PartnerRebateCard }>();
const { t } = useI18n();

const money = (rows: MoneyByCurrency): string =>
    rows.map(r => formatMoney(r.amount, r.currency)).join(' + ') || '—';

const counters = computed(() => {
    const totals = cardTotals(props.card);
    return [
        { key: 'agreements', value: props.card.activeAgreementCount },
        { key: 'programs', value: props.card.programCount },
        { key: 'available', value: props.card.availableProgramCount },
        { key: 'forecast', value: money(totals.forecast) },
        { key: 'confirmed', value: money(totals.confirmed) },
    ];
});
</script>

<template>
    <MvKpiCarousel>
        <MvKpiCard
            v-for="c in counters"
            :key="c.key"
            :label="t(`partners.rebate.counters.${c.key}`)"
            :value="c.value"
            :data-testid="`partner-rebate-counter-${c.key}`"
        />
    </MvKpiCarousel>
</template>
