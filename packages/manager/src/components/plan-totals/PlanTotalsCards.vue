<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvKpiCard, MvKpiCarousel } from '@mivend/ui-kit';
import type { TotalLevel } from '../../api/customerPlanTotals';
import { useCurrency } from '../../composables/useCurrency';

defineProps<{ level: TotalLevel }>();
const { t, n } = useI18n();
const { formatMinor } = useCurrency();
const money = (value: number | null): string => (value === null ? '—' : formatMinor(value));
</script>

<template>
    <MvKpiCarousel>
        <MvKpiCard
            :label="t('planTotals.columns.total')"
            :value="money(level.node.totals.total)"
            :caption="t('planTotals.cards.customers', { n: n(level.node.totals.customers) })"
        />
        <MvKpiCard
            :label="t('planTotals.columns.primaryAmount')"
            :value="money(level.node.totals.primaryAmount)"
            :caption="t('planTotals.cards.missing', { n: n(level.node.totals.missingPrimary) })"
        />
        <MvKpiCard
            :label="t('planTotals.columns.productAmount')"
            :value="money(level.node.totals.productAmount)"
            :caption="t('planTotals.cards.missing', { n: n(level.node.totals.missingProduct) })"
        />
        <MvKpiCard
            :label="t('planTotals.cards.otherTerritory')"
            :value="n(level.node.totals.otherTerritory)"
            :caption="t('planTotals.cards.otherTerritoryCaption')"
        />
    </MvKpiCarousel>
</template>
