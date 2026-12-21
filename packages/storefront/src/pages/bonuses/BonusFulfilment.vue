<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvProgressBar } from '@mivend/ui-kit';
import { formatKilograms } from '../../i18n/format';
import { formatMinor } from '../account/balanceFormat';
import { formatRate } from './bonusView';
import type { BonusCard } from './useBonuses';

const props = defineProps<{ card: BonusCard }>();
const { t } = useI18n();
const terms = computed(() => props.card.agreement.commitmentTerms);
const done = computed(() => props.card.progress?.commitment ?? null);
// Money in minor units, or kilograms.
const figure = (value: number): string =>
    terms.value?.kind === 'weight'
        ? formatKilograms(value)
        : formatMinor(value, props.card.agreement.currency);
</script>

<template>
    <div v-if="terms" class="bon-section" data-testid="bonus-fulfilment">
        <h3 class="bon-section__title">{{ t('bonuses.fulfilment.title') }}</h3>
        <p class="bon-fact">
            {{
                t('bonuses.fulfilment.target', {
                    number: terms.number,
                    target: figure(terms.target),
                })
            }}
        </p>
        <p class="bon-muted">
            {{
                t('bonuses.fulfilment.condition', {
                    rate: formatRate(card.agreement.scale[0]?.ratePercent ?? 0),
                })
            }}
        </p>
        <template v-if="done">
            <MvProgressBar
                :value="Math.min(done.percent, 100)"
                :max="100"
                :label="
                    t('bonuses.fulfilment.progress', {
                        achieved: figure(done.achieved),
                        target: figure(done.target),
                        percent: done.percent,
                    })
                "
            />
            <p class="bon-fact">
                {{ t(`bonuses.fulfilment.${done.met ? 'met' : 'notMet'}`) }}
            </p>
        </template>
    </div>
</template>
