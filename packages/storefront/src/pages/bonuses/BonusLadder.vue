<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatKilograms } from '../../i18n/format';
import { formatMinor } from '../account/balanceFormat';
import { formatRate, type LadderStep } from './bonusView';

// Steps of a volume agreement are kilograms, any other are money.
const props = defineProps<{ steps: LadderStep[]; currency: string; metric?: string }>();
const from = (threshold: number): string =>
    props.metric === 'volume' ? formatKilograms(threshold) : formatMinor(threshold, props.currency);

const { t } = useI18n();
</script>

<template>
    <ol class="bon-ladder">
        <li
            v-for="step in steps"
            :key="step.index"
            class="bon-step"
            :class="`bon-step--${step.state}`"
            :aria-current="step.state === 'current' ? 'step' : undefined"
        >
            <span class="bon-step__rate">{{ formatRate(step.ratePercent) }}</span>
            <span class="bon-step__threshold">{{
                t('bonuses.ladder.from', { amount: from(step.threshold) })
            }}</span>
            <span v-if="step.state === 'current'" class="bon-step__tag">{{
                t('bonuses.ladder.reached')
            }}</span>
            <span v-else-if="step.state === 'next'" class="bon-step__tag bon-step__tag--next">{{
                t('bonuses.ladder.next')
            }}</span>
        </li>
    </ol>
</template>
