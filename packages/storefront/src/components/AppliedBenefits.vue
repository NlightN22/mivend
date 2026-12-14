<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatDocumentNumber } from '@mivend/ui-kit';
import { benefitText, type BenefitView } from '../utils/benefitText';

defineProps<{ benefits: Array<BenefitView & { lineCount: number }> }>();
const { t } = useI18n();

function sentence(benefit: BenefitView): string {
    const { key, params } = benefitText(benefit, number =>
        t('commercialTerms.untitled', { number: formatDocumentNumber(number) }),
    );
    return t(key, params);
}
</script>

<template>
    <section v-if="benefits.length > 0" class="benefits" data-testid="applied-benefits">
        <h2 class="benefits__title">{{ t('benefits.title') }}</h2>
        <ul class="benefits__list">
            <li v-for="(benefit, index) in benefits" :key="index" class="benefits__row">
                <span class="benefits__text">{{ sentence(benefit) }}</span>
                <span class="benefits__lines">{{ t('benefits.lines', benefit.lineCount) }}</span>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.benefits {
    background: var(--app-surface);
    border: 1px solid var(--app-nav-border);
    border-radius: 20px;
    padding: 18px 20px;
}
.benefits__title {
    margin: 0 0 10px;
    font-size: 16px;
    font-weight: 950;
    letter-spacing: -0.03em;
}
.benefits__list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
}
.benefits__row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    font-size: 13px;
    color: var(--app-text-body2);
}
.benefits__text {
    min-width: 0;
    overflow-wrap: anywhere;
}
.benefits__lines {
    white-space: nowrap;
    color: var(--app-nav-label);
    font-size: 12px;
}
</style>
