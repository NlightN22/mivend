<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatMinor } from '../account/balanceFormat';
import { formatRate, type LadderStep } from './bonusView';

defineProps<{ steps: LadderStep[]; currency: string }>();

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
                t('bonuses.ladder.from', { amount: formatMinor(step.threshold, currency) })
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
