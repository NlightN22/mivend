<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FacetOption } from '../../api/discounts';
import type { DocumentTemplate } from '../../api/documentTemplates';
import { useLadderText } from '../../composables/useLadderText';
import { ladderToValue } from '../../utils/ladderForm';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { formatDate } from '../../i18n/format';
import TermsSummary from '../document-template/TermsSummary.vue';
import { benefitText, benefitTypeLabel, toMinorUnits } from './benefit';
import type { SpecialTermsFormState } from './specialTermsForm';
import { topStepPercent, usesSteps } from './specialTermsLadder';

const props = defineProps<{
    form: SpecialTermsFormState;
    facets: FacetOption[];
    partnerName: string;
    customerNames: string[];
    template: DocumentTemplate | null;
    priceTypeNames?: Map<string, string>;
}>();
const { t } = useI18n();
const labels = useMechanismTemplateLabels();
const ladderText = useLadderText();

const lines = computed(() => {
    const f = props.form;
    const fixed = f.benefitType === 'fixed-price';
    const facet = props.facets.find(x => x.code === f.facetCode);
    const value = facet?.values.find(v => v.code === f.facetValueCode);
    const products = f.productIds.length
        ? t('documentTemplates.summary.chosenProducts', { count: f.productIds.length })
        : facet
          ? `${facet.name}: ${value?.name ?? t('specialTerms.form.valueNotChosen')}`
          : t('specialTerms.form.allProducts');
    const benefit = benefitText({
        benefitType: f.benefitType,
        percent: usesSteps(f)
            ? topStepPercent(f.ladder)
            : f.percent.trim()
              ? Number(f.percent)
              : null,
        fixedPrice: fixed ? toMinorUnits(f.fixedPrice) : null,
        currencyCode: f.currencyCode,
    });
    const recipients = [props.partnerName, props.customerNames.join(', ')]
        .filter(Boolean)
        .join(': ');
    const commitment = f.contractCommitmentId
        ? t('documentTemplates.summary.linked')
        : f.commitmentExceptionReason.trim();
    const day = (date: string): string => (date ? formatDate(date) : '—');
    return [
        ...(props.template
            ? [
                  {
                      label: t('documentTemplates.label'),
                      value: `${labels.templateName(props.template)} (v${props.template.version})`,
                  },
              ]
            : []),
        {
            label: t('specialTerms.detail.benefitType'),
            value: `${benefitTypeLabel(f.benefitType)}: ${benefit}`,
        },
        ...(usesSteps(f)
            ? [{ label: t('marketing.ladder.scale'), value: ladderText(ladderToValue(f.ladder)) }]
            : []),
        { label: t('specialTerms.form.fields.productGroup'), value: products },
        {
            label: t('specialTerms.form.fields.priceTypeCode'),
            value: props.priceTypeNames?.get(f.priceTypeCode) ?? f.priceTypeCode,
        },
        {
            label: t('documentTemplates.summary.period'),
            value: `${day(f.validFrom)} — ${day(f.validTo)}`,
        },
        { label: t('documentTemplates.summary.recipients'), value: recipients },
        { label: t('documentTemplates.summary.commitment'), value: commitment },
        {
            label: t('specialTerms.form.fields.commitmentMissAction'),
            value: t(`specialTerms.missAction.${f.commitmentMissAction || 'unset'}`),
        },
        { label: t('specialTerms.form.fields.justification'), value: f.justification },
    ];
});
</script>

<template>
    <TermsSummary :lines="lines" />
</template>
