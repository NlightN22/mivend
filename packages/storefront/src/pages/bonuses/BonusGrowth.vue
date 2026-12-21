<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDate, formatNumber } from '../../i18n/format';
import { formatMinor } from '../account/balanceFormat';
import { formatRate } from './bonusView';
import type { BonusCard } from './useBonuses';

const percent = (value: number): string => formatNumber(value, { maximumFractionDigits: 2 });

// What an agreement card and a program participation both provide.
const props = defineProps<{
    // Not participating: the agreed rule only, no base or growth.
    termsOnly?: boolean;
    card: {
        agreement: Pick<BonusCard['agreement'], 'growth' | 'scale' | 'currency'>;
        progress?: Pick<NonNullable<BonusCard['progress']>, 'growth' | 'ratePercent'> | null;
    };
}>();
const { t, te } = useI18n();
const terms = computed(() => props.card.agreement.growth);
const growth = computed(() => props.card.progress?.growth ?? null);
const money = (minor: number): string => formatMinor(minor, props.card.agreement.currency);
</script>

<template>
    <div v-if="terms" class="bon-section" data-testid="bonus-growth">
        <h3 class="bon-section__title">{{ t('bonuses.growth.title') }}</h3>
        <p class="bon-fact">{{ t('bonuses.growth.formula') }}</p>
        <p class="bon-fact">
            {{
                t('bonuses.growth.source', {
                    period: te(`bonuses.growth.basePeriod.${terms.basePeriod}`)
                        ? t(`bonuses.growth.basePeriod.${terms.basePeriod}`)
                        : t('bonuses.growth.basePeriodUnknown'),
                })
            }}
            <template v-if="terms.minimumBase">
                · {{ t('bonuses.growth.minimum', { amount: money(terms.minimumBase) }) }}
            </template>
        </p>
        <ul class="bon-items">
            <li v-for="step in card.agreement.scale" :key="step.threshold">
                {{
                    t('bonuses.growth.step', {
                        from: percent(step.threshold),
                        rate: formatRate(step.ratePercent),
                    })
                }}
            </li>
        </ul>
        <template v-if="termsOnly" />
        <p v-else-if="!growth || growth.state === 'unknown'" class="bon-muted">
            {{ t('bonuses.growth.unknown') }}
        </p>
        <p v-else-if="growth.state === 'no-base'" class="bon-muted">
            {{ t('bonuses.growth.noBase') }}
        </p>
        <template v-else-if="growth.base">
            <p class="bon-muted">
                {{
                    t('bonuses.growth.fixed', {
                        base: money(growth.base.effective),
                        from: formatDate(growth.base.baseFrom),
                        to: formatDate(growth.base.baseTo),
                    })
                }}
            </p>
            <p v-if="card.progress" class="bon-fact" data-testid="bonus-growth-rate">
                {{ t('bonuses.growth.rateNow', { rate: formatRate(card.progress.ratePercent) }) }}
            </p>
            <p v-if="growth.growthPercent != null" class="bon-fact">
                {{ t('bonuses.growth.growth', { percent: percent(growth.growthPercent) }) }}
            </p>
        </template>
    </div>
</template>

<style scoped>
.bon-items {
    margin: 0;
    padding-left: 18px;
    overflow-wrap: anywhere;
}
</style>
