<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge, formatDocumentNumber } from '@mivend/ui-kit';
import { formatDate, formatMoney } from '../../i18n/format';
import { formatTierValue } from '../../utils/discount';
import type { CommercialTerm } from './useCommercialTerms';

const props = defineProps<{ term: CommercialTerm }>();
const { t } = useI18n();

const VARIANT = {
    active: 'success',
    upcoming: 'info',
    ended: 'neutral',
    stopped: 'warning',
} as const;
const variant = computed(() => VARIANT[props.term.status as keyof typeof VARIANT] ?? 'neutral');
const number = computed(() => formatDocumentNumber(props.term.number));
const steps = computed(() => {
    const { ladder } = props.term;
    if (!ladder) return [];
    const metric = ladder.metric === 'weight' ? 'WEIGHT' : 'AMOUNT';
    return ladder.steps.map(s => ({
        from: formatTierValue(s.threshold, metric),
        percent: s.percent,
    }));
});
const benefit = computed(() => {
    const { benefitType, fixedPrice, currencyCode, percent, ladder } = props.term;
    if (ladder) return t('commercialTerms.upToPercent', { percent });
    if (benefitType === 'fixed-price') {
        const price = formatMoney((fixedPrice ?? 0) / 100, currencyCode ?? '');
        return t('commercialTerms.fixedPrice', { price });
    }
    const key = benefitType === 'final-discount' ? 'finalPercent' : 'percent';
    return t(`commercialTerms.${key}`, { percent });
});
</script>

<template>
    <article class="term-card" data-testid="commercial-term">
        <header class="term-card__head">
            <h2 class="term-card__title">
                {{ term.title || t(`commercialTerms.untitled.${term.kind}`, { number }) }}
            </h2>
            <div class="term-card__badges">
                <MvStatusBadge variant="neutral" data-testid="commercial-term-kind">{{
                    t(`commercialTerms.kind.${term.kind}`)
                }}</MvStatusBadge>
                <MvStatusBadge :variant="variant">{{
                    t(`commercialTerms.status.${term.status}`)
                }}</MvStatusBadge>
            </div>
        </header>
        <div class="term-card__percent">
            {{ benefit }}
        </div>
        <div v-if="steps.length" class="term-card__ladder" data-testid="commercial-term-ladder">
            <p>{{ t('commercialTerms.ladderHint') }}</p>
            <ul>
                <li v-for="step in steps" :key="step.percent">
                    {{ t('commercialTerms.ladderStep', step) }}
                </li>
            </ul>
        </div>
        <dl class="term-card__facts">
            <div>
                <dt>{{ t('commercialTerms.productGroup') }}</dt>
                <dd>{{ term.productGroupName ?? t('commercialTerms.allProducts') }}</dd>
            </div>
            <div>
                <dt>{{ t('commercialTerms.period') }}</dt>
                <dd>{{ formatDate(term.validFrom) }} – {{ formatDate(term.validTo) }}</dd>
            </div>
            <div v-if="term.stoppedAt">
                <dt>{{ t('commercialTerms.stoppedAt') }}</dt>
                <dd data-testid="commercial-term-stopped">{{ formatDate(term.stoppedAt) }}</dd>
            </div>
            <div>
                <dt>{{ t('commercialTerms.number') }}</dt>
                <dd>{{ number }}</dd>
            </div>
        </dl>
    </article>
</template>

<style scoped>
.term-card {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 18px 20px;
    background: var(--app-surface);
    border: 1px solid var(--app-border-glass);
    border-radius: 20px;
    box-shadow: 0 14px 36px var(--app-ink-08);
}

.term-card__head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px 12px;
}

.term-card__badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.term-card__title {
    margin: 0;
    min-width: 0;
    font-size: 18px;
    font-weight: 950;
    letter-spacing: -0.03em;
    overflow-wrap: anywhere;
}

.term-card__percent {
    font-size: 30px;
    font-weight: 950;
    letter-spacing: -0.045em;
}

.term-card__ladder {
    font-size: 14px;
}

.term-card__ladder p {
    margin: 0 0 4px;
    color: var(--app-nav-label);
}

.term-card__ladder ul {
    margin: 0;
    padding-left: 18px;
}

.term-card__facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px 18px;
    margin: 0;
}

.term-card__facts dt {
    color: var(--app-nav-label);
    font-size: 12px;
    font-weight: 850;
}

.term-card__facts dd {
    margin: 2px 0 0;
    font-size: 14px;
    overflow-wrap: anywhere;
}

@media (max-width: 640px) {
    .term-card__facts {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
