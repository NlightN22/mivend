<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvProgressBar } from '@mivend/ui-kit';
import { formatDate, formatKilograms } from '../../i18n/format';
import { formatMinor } from '../account/balanceFormat';
import BonusAssortment from './BonusAssortment.vue';
import BonusFulfilment from './BonusFulfilment.vue';
import BonusGrowth from './BonusGrowth.vue';
import BonusLadder from './BonusLadder.vue';
import BonusSettlements from './BonusSettlements.vue';
import { formatPeriod, formatRate, ladderOf } from './bonusView';
import type { BonusCard } from './useBonuses';

const props = defineProps<{ card: BonusCard }>();

const { t, te } = useI18n();
const agreement = computed(() => props.card.agreement);
const progress = computed(() => props.card.progress);
const figuresKnown = computed(
    () => !agreement.value.growth || progress.value?.growth?.state === 'fixed',
);
const steps = computed(() => ladderOf(agreement.value.scale, progress.value));
const label = (group: string, code: string): string =>
    te(`bonuses.${group}.${code}`) ? t(`bonuses.${group}.${code}`) : code;
const money = (minor: number): string => formatMinor(minor, agreement.value.currency);
const byVolume = computed(() => agreement.value.metric === 'volume');
// Money goal and forecast say nothing about a scale in kilograms.
const commitment = computed(() => agreement.value.commitmentTerms);
const moneyScale = computed(
    () =>
        !agreement.value.assortment &&
        !agreement.value.growth &&
        !commitment.value &&
        !byVolume.value,
);
</script>

<template>
    <article class="bon-card">
        <header class="bon-card__head">
            <div>
                <h2 class="bon-card__title">
                    {{ t('bonuses.agreement', { number: agreement.number }) }}
                </h2>
                <div class="bon-muted">
                    {{ formatPeriod(agreement.periodFrom, agreement.periodTo) }}
                </div>
            </div>
            <span class="bon-badge">{{ label('status', agreement.status) }}</span>
        </header>

        <dl class="bon-facts">
            <div>
                <dt>{{ t('bonuses.terms.metric') }}</dt>
                <dd>{{ label('metric', agreement.metric) }}</dd>
            </div>
            <div>
                <dt>{{ t('bonuses.terms.interval') }}</dt>
                <dd>{{ label('interval', agreement.settlementInterval) }}</dd>
            </div>
            <div v-if="agreement.goalAmount != null">
                <dt>{{ t('bonuses.terms.goal') }}</dt>
                <dd>{{ money(agreement.goalAmount) }}</dd>
            </div>
            <div v-if="agreement.limitAmount != null">
                <dt>{{ t('bonuses.terms.limit') }}</dt>
                <dd>{{ money(agreement.limitAmount) }}</dd>
            </div>
        </dl>

        <div class="bon-section">
            <h3 class="bon-section__title">{{ t('bonuses.progress.title') }}</h3>
            <p v-if="!progress" class="bon-unknown">{{ t('bonuses.progress.unknown') }}</p>
            <template v-else>
                <div
                    v-if="!agreement.assortment && !agreement.growth && !commitment"
                    class="bon-now"
                >
                    <span class="bon-now__rate">{{ formatRate(progress.ratePercent) }}</span>
                    <span class="bon-muted">{{
                        progress.currentStep == null
                            ? t('bonuses.progress.belowFirst')
                            : t('bonuses.progress.step', {
                                  step: progress.currentStep + 1,
                                  total: agreement.scale.length,
                              })
                    }}</span>
                </div>
                <p class="bon-fact">
                    {{
                        agreement.goalAmount != null
                            ? t('bonuses.progress.purchasesOfGoal', {
                                  fact: money(progress.factAmount),
                                  goal: money(agreement.goalAmount),
                              })
                            : t('bonuses.progress.purchases', { fact: money(progress.factAmount) })
                    }}
                </p>
                <p
                    v-if="progress.volumeKg != null && !commitment"
                    class="bon-fact"
                    data-testid="bonus-volume"
                >
                    {{
                        t('bonuses.progress.shipped', {
                            volume: formatKilograms(progress.volumeKg),
                        })
                    }}
                </p>
                <p v-if="progress.unweighedAmount" class="bon-muted" data-testid="bonus-unweighed">
                    {{
                        t('bonuses.progress.unweighed', {
                            amount: money(progress.unweighedAmount),
                        })
                    }}
                </p>
                <MvProgressBar
                    v-if="progress.goalPercent != null"
                    :value="progress.goalPercent"
                    :max="100"
                    :label="t('bonuses.progress.goalPercent', { percent: progress.goalPercent })"
                />
                <p v-if="figuresKnown && progress.nextRatePercent != null" class="bon-muted">
                    {{
                        t('bonuses.progress.nextRate', {
                            rate: formatRate(progress.nextRatePercent),
                        })
                    }}
                </p>
                <p v-if="figuresKnown && progress.missingToNext != null" class="bon-muted">
                    {{
                        t('bonuses.progress.toNext', {
                            amount: byVolume
                                ? formatKilograms(progress.missingToNext)
                                : money(progress.missingToNext),
                        })
                    }}
                </p>
                <p
                    v-else-if="!agreement.assortment && !agreement.growth && !commitment"
                    class="bon-muted"
                >
                    {{ t('bonuses.progress.top') }}
                </p>
                <p v-if="figuresKnown" class="bon-fact">
                    {{
                        t('bonuses.progress.ifEndedNow', {
                            amount: money(progress.amountIfEndedNow),
                        })
                    }}
                </p>
                <p v-if="moneyScale" class="bon-fact" data-testid="bonus-forecast">
                    {{
                        progress.forecastBonusAmount != null && progress.forecastTurnover != null
                            ? t('bonuses.progress.forecast', {
                                  amount: money(progress.forecastBonusAmount),
                                  turnover: money(progress.forecastTurnover),
                              })
                            : t('bonuses.progress.forecastLater')
                    }}
                </p>
                <p v-if="moneyScale" class="bon-fact">
                    {{
                        progress.amountAtGoal != null
                            ? t('bonuses.progress.atGoal', { amount: money(progress.amountAtGoal) })
                            : t('bonuses.progress.atGoalUnknown')
                    }}
                </p>
                <p class="bon-muted">
                    {{ t('bonuses.progress.dataDate', { date: formatDate(progress.dataDate) }) }}
                </p>
            </template>
        </div>

        <BonusFulfilment v-if="commitment" :card="card" />
        <template v-else-if="agreement.assortment">
            <BonusAssortment
                :assortment="agreement.assortment"
                :progress="progress?.assortment ?? null"
            />
            <p class="bon-fact">
                {{
                    t('bonuses.assortment.rate', {
                        rate: formatRate(agreement.scale[0]?.ratePercent ?? 0),
                    })
                }}
            </p>
        </template>
        <BonusGrowth v-else-if="agreement.growth" :card="card" />
        <div v-else class="bon-section">
            <h3 class="bon-section__title">{{ t('bonuses.ladder.title') }}</h3>
            <p
                v-if="agreement.scaleMethod === 'progressive'"
                class="bon-muted"
                data-testid="bonus-progressive"
            >
                {{ t('bonuses.ladder.progressive') }}
            </p>
            <BonusLadder :steps="steps" :currency="agreement.currency" :metric="agreement.metric" />
        </div>

        <BonusSettlements :settlements="card.settlements" :currency="agreement.currency" />
    </article>
</template>
