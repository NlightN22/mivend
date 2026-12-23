<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { MarketingFormState } from '../../composables/useMarketingForm';
import { useCurrency } from '../../composables/useCurrency';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { formatDate } from '../../i18n/format';
import { useLadderText } from '../../composables/useLadderText';
import { ladderToValue } from '../../utils/ladderForm';
import { parseBudgetMinor } from '../../utils/marketingBudget';
import { usePriceTypeNames } from '../../composables/usePriceTypeNames';
import TermsSummary from '../document-template/TermsSummary.vue';

const props = defineProps<{ state: MarketingFormState }>();
const { t } = useI18n();
const { formatMinor } = useCurrency();
const labels = useMechanismTemplateLabels();

const ladderText = useLadderText();

const { names: typeNames } = usePriceTypeNames();
const lines = computed(() => {
    const m = props.state;
    const f = m.form;
    const template = m.templates.selected.value;
    const facet = m.facets.value.find(x => x.code === f.facetCode);
    const value = m.facetValueOptions.value.find(v => v.value === f.facetValueCode);
    const names = m.customerOptions.value
        .filter(o => f.counterpartyIds.includes(o.value))
        .map(o => o.label);
    const budget = parseBudgetMinor(f.budget);
    const target = parseBudgetMinor(f.targetSales);
    const day = (date: string): string => (date ? formatDate(date) : '—');
    return [
        ...(template
            ? [
                  {
                      label: t('documentTemplates.label'),
                      value: `${labels.templateName(template)} (v${template.version})`,
                  },
              ]
            : []),
        f.benefitType === 'gift' || f.benefitType === 'bundle'
            ? {
                  label: t('marketing.form.mechanic'),
                  value: t(`marketing.form.mechanics.${f.benefitType}`),
              }
            : f.benefitType === 'ladder'
              ? {
                    label: t('marketing.ladder.scale'),
                    value: ladderText(ladderToValue(f.ladder)),
                }
              : { label: t('marketing.columns.percent'), value: f.percent ? `${f.percent}%` : '' },
        {
            label: t('marketing.columns.productGroup'),
            value: facet ? [facet.name, value?.label].filter(Boolean).join(': ') : '',
        },
        {
            label: t('marketing.columns.priceType'),
            value: (f.priceTypeCodes[0] ? f.priceTypeCodes : [f.priceTypeCode])
                .map(c => typeNames.value.get(c) ?? c)
                .join(', '),
        },
        {
            label: t('documentTemplates.summary.period'),
            value: `${day(f.periodFrom)} — ${day(f.periodTo)}`,
        },
        {
            label: t('documentTemplates.summary.recipients'),
            value: f.allCustomers
                ? t('marketing.scope.all')
                : [m.partner.value?.label, names.join(', ')].filter(Boolean).join(': '),
        },
        {
            label: t('marketing.form.budget'),
            value: typeof budget === 'number' ? formatMinor(budget) : t('marketing.card.noBudget'),
        },
        {
            label: t('marketing.form.targetSales'),
            value: typeof target === 'number' ? formatMinor(target) : t('marketing.card.noTarget'),
        },
        { label: t('marketing.form.justification'), value: f.justification },
    ];
});
</script>

<template>
    <TermsSummary :lines="lines" />
</template>
