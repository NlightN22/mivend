<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDecimal } from '../contracts/contractFormat';
import { formatDate } from '../../i18n/format';
import { fetchSpecialTermsEconomics } from '../../api/specialTermsEconomics';
import SpecialTermsPayback from './SpecialTermsPayback.vue';
import {
    useSpecialTermsEconomics,
    type EconomicsSubject,
} from '../../composables/useSpecialTermsEconomics';
import { useAuthStore } from '../../stores/auth';

const props = defineProps<{
    subject: EconomicsSubject;
    // Only rows filed before #544 can be company-wide.
    companyWide?: boolean;
    markup?: boolean;
}>();
const { t } = useI18n();
const auth = useAuthStore();
const allowed = computed(() => auth.hasPermission('ReadAnalytics'));
const { answer, ready } = useSpecialTermsEconomics(
    () =>
        allowed.value && !props.companyWide
            ? props.subject
            : { ...props.subject, counterpartyIds: [] },
    fetchSpecialTermsEconomics,
);
const note = computed(() => {
    if (!allowed.value) return 'noRight';
    if (props.companyWide) return 'companyWide';
    if (!ready.value) return 'incomplete';
    if (answer.value === null) return 'loading';
    if (answer.value === 'unavailable' || !answer.value.available) return 'unavailable';
    return '';
});
const figures = computed(() =>
    !note.value && answer.value && answer.value !== 'unavailable' ? answer.value : null,
);
</script>

<template>
    <section class="economics" data-testid="special-terms-economics">
        <h3 class="economics__title">{{ t('specialTerms.economics.title') }}</h3>
        <p v-if="note" class="economics__note">{{ t(`specialTerms.economics.${note}`) }}</p>
        <template v-else-if="figures">
            <p class="economics__note">
                {{
                    t('specialTerms.economics.period', {
                        from: formatDate(figures.periodFrom),
                        to: formatDate(figures.periodTo),
                    })
                }}
            </p>
            <p v-if="figures.allProducts && subject.facetValueCode" class="economics__note">
                {{ t('specialTerms.economics.allProducts') }}
            </p>
            <p v-if="!figures.lines.length" class="economics__note">
                {{ t('specialTerms.economics.noSales') }}
            </p>
            <dl v-for="line in figures.lines" :key="line.currency" class="economics__line">
                <div>
                    <dt>{{ t('specialTerms.economics.turnover') }}</dt>
                    <dd>{{ formatDecimal(line.turnover, line.currency || null) }}</dd>
                </div>
                <div>
                    <dt>{{ t(`specialTerms.economics.${markup ? 'markupAmount' : 'cost'}`) }}</dt>
                    <dd>{{ formatDecimal(line.cost, line.currency || null) }}</dd>
                </div>
            </dl>
        </template>
        <SpecialTermsPayback
            v-if="!markup && subject.contractCommitmentId && !companyWide"
            :subject="subject"
        />
    </section>
</template>

<style scoped>
.economics {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
}

.economics__title {
    margin: 0;
    font-size: 14px;
}

.economics__note {
    margin: 0;
    font-size: 12px;
    color: var(--app-text-grey);
}

.economics__line {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    margin: 0;
}

.economics__line dt {
    font-size: 12px;
    color: var(--app-text-grey);
}

.economics__line dd {
    margin: 0;
    overflow-wrap: anywhere;
}

@media (max-width: 640px) {
    .economics__line {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
