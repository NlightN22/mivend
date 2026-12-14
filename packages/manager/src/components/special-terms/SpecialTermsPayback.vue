<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fetchSpecialTermsPayback } from '../../api/specialTermsPayback';
import {
    useSpecialTermsEconomics,
    type EconomicsSubject,
} from '../../composables/useSpecialTermsEconomics';
import { formatDecimal } from '../contracts/contractFormat';
import { formatDate } from '../../i18n/format';
import { useAuthStore } from '../../stores/auth';

const props = defineProps<{ subject: EconomicsSubject }>();
const { t } = useI18n();
const auth = useAuthStore();
const allowed = computed(
    () => auth.hasPermission('ReadAnalytics') && auth.hasPermission('ReadConfidentialPriceTypes'),
);
const { answer, ready } = useSpecialTermsEconomics(
    () => (allowed.value ? props.subject : { ...props.subject, counterpartyIds: [] }),
    fetchSpecialTermsPayback,
);
const figures = computed(() =>
    answer.value && answer.value !== 'unavailable' ? answer.value : null,
);
const note = computed(() => {
    if (!allowed.value) return 'noRight';
    if (!ready.value) return '';
    if (answer.value === null) return 'loading';
    if (!figures.value || figures.value.state === 'unavailable') return 'unavailable';
    return figures.value.state === 'not_payable' ? 'notPayable' : '';
});
</script>

<template>
    <div v-if="note || figures" class="payback" data-testid="special-terms-payback">
        <h4 class="payback__title">{{ t('specialTerms.economics.payback.title') }}</h4>
        <p v-if="note" class="payback__note">
            {{ t(`specialTerms.economics.payback.${note}`) }}
        </p>
        <p v-else-if="figures" class="payback__value">
            {{
                t('specialTerms.economics.payback.growth', {
                    growth: formatDecimal(figures.growthPercent ?? '', null),
                })
            }}
        </p>
        <template v-if="figures && figures.state !== 'unavailable'">
            <p class="payback__note">
                {{
                    t('specialTerms.economics.payback.basis', {
                        from: formatDate(figures.periodFrom),
                        to: formatDate(figures.periodTo),
                    })
                }}
            </p>
            <p v-if="figures.linesWithCost < figures.linesTotal" class="payback__note">
                {{
                    t('specialTerms.economics.payback.coverage', {
                        known: figures.linesWithCost,
                        total: figures.linesTotal,
                    })
                }}
            </p>
            <p v-if="figures.linesEstimated" class="payback__note">
                {{ t('specialTerms.economics.payback.estimated', { n: figures.linesEstimated }) }}
            </p>
            <p v-if="figures.allProducts && subject.facetValueCode" class="payback__note">
                {{ t('specialTerms.economics.allProducts') }}
            </p>
        </template>
    </div>
</template>

<style scoped>
.payback {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
}

.payback__title {
    margin: 0;
    font-size: 13px;
}

.payback__value {
    margin: 0;
}

.payback__note {
    margin: 0;
    font-size: 12px;
    color: var(--app-text-grey);
}
</style>
