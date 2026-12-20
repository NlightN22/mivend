<script setup lang="ts">
import { computed, watch, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvSkeleton } from '@mivend/ui-kit';
import { useLatestRequest } from '@mivend/ui-kit/src/composables/useLatestRequest';
import { fetchMarketingResults, type MarketingResultsAnswer } from '../../api/marketingResults';
import { formatDate } from '../../i18n/format';
import { useAuthStore } from '../../stores/auth';
import { formatDecimal } from '../contracts/contractFormat';
import MarketingCardSection from './MarketingCardSection.vue';

const props = defineProps<{ activityId: string }>();
const { t, locale } = useI18n();
const auth = useAuthStore();
const allowed = computed(() => auth.hasPermission('ReadAnalytics'));
const answer = ref<MarketingResultsAnswer | 'failed' | null>(null);

const request = useLatestRequest(
    async (id: string) => {
        try {
            return await fetchMarketingResults(id);
        } catch (e) {
            console.warn('[marketing] the results are unavailable:', e);
            return 'failed' as const;
        }
    },
    result => {
        answer.value = result;
    },
);
watch(
    [() => props.activityId, allowed],
    ([id, can]) => {
        answer.value = null;
        request.cancel();
        if (can) void request.run(id);
    },
    { immediate: true },
);

const results = computed(() =>
    answer.value && answer.value !== 'failed' && answer.value.state === 'ok' ? answer.value : null,
);
const note = computed(() => {
    if (!allowed.value) return 'noRight';
    if (answer.value === null) return '';
    if (answer.value === 'failed' || answer.value.state === 'unavailable') return 'unavailable';
    if (answer.value.state === 'not-approved') return 'notApproved';
    return answer.value.state === 'not-started' ? 'notStarted' : '';
});

const range = (from: unknown, to: unknown): string =>
    `${formatDate(String(from))} — ${formatDate(String(to))}`;

// Display only: the amounts themselves stay the server's decimal strings.
function change(sales: string, previous: string): string {
    const before = Number(previous);
    if (!(before > 0)) return '—';
    return new Intl.NumberFormat(locale.value, {
        style: 'percent',
        maximumFractionDigits: 1,
        signDisplay: 'exceptZero',
    }).format((Number(sales) - before) / before);
}

// Display only: the share of the whole-period target that the sales so far reached.
function share(sales: string, target: string | null): string {
    if (target === null || !(Number(target) > 0)) return '—';
    return new Intl.NumberFormat(locale.value, {
        style: 'percent',
        maximumFractionDigits: 1,
    }).format(Number(sales) / Number(target));
}
</script>

<template>
    <MarketingCardSection
        :title="t('marketing.card.results')"
        :filled="!!results?.lines.length"
        data-section="results"
    >
        <p v-if="note" class="results__note">{{ t(`marketing.results.${note}`) }}</p>
        <MvSkeleton v-else-if="!results" />
        <div v-else class="results">
            <p class="results__note">
                {{
                    t('marketing.results.periods', {
                        current: range(results.periodFrom, results.periodTo),
                        previous: range(results.previousFrom, results.previousTo),
                    })
                }}
            </p>
            <p v-if="results.allCustomers" class="results__note">
                {{ t('marketing.results.allCustomers') }}
            </p>
            <p v-if="results.allProducts" class="results__note">
                {{ t('marketing.results.allProducts') }}
            </p>
            <p v-if="!results.lines.length" class="results__note">
                {{ t('marketing.results.noSales') }}
            </p>
            <dl v-for="line in results.lines" :key="line.currency" class="results__line">
                <div>
                    <dt>{{ t('marketing.results.sales') }}</dt>
                    <dd>{{ formatDecimal(line.sales, line.currency || null) }}</dd>
                </div>
                <div>
                    <dt>{{ t('marketing.results.previousSales') }}</dt>
                    <dd>{{ formatDecimal(line.previousSales, line.currency || null) }}</dd>
                </div>
                <div>
                    <dt>{{ t('marketing.results.change') }}</dt>
                    <dd>{{ change(line.sales, line.previousSales) }}</dd>
                </div>
                <template
                    v-if="results.targetSales !== null && line.currency === results.targetCurrency"
                >
                    <div>
                        <dt>{{ t('marketing.results.target') }}</dt>
                        <dd>{{ formatDecimal(results.targetSales, line.currency || null) }}</dd>
                    </div>
                    <div>
                        <dt>{{ t('marketing.results.targetShare') }}</dt>
                        <dd>{{ share(line.sales, results.targetSales) }}</dd>
                    </div>
                </template>
                <div v-if="line.discountCost !== null">
                    <dt>{{ t('marketing.results.discountCost') }}</dt>
                    <dd>{{ formatDecimal(line.discountCost, line.currency || null) }}</dd>
                </div>
            </dl>
            <p v-if="results.lines.some(l => l.discountCost !== null)" class="results__note">
                {{ t('marketing.results.costHint') }}
            </p>
        </div>
    </MarketingCardSection>
</template>

<style scoped>
.results {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
}

.results__note {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.results__line {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
    margin: 0;
}

.results__line dt {
    font-size: 12px;
    color: var(--app-text-grey);
}

.results__line dd {
    margin: 0;
    overflow-wrap: anywhere;
}

@media (max-width: 640px) {
    .results__line {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
