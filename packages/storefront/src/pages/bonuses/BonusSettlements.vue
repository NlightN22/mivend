<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatMinor } from '../account/balanceFormat';
import { formatPeriod } from './bonusView';
import type { BonusSettlement } from './useBonuses';

defineProps<{ settlements: BonusSettlement[]; currency: string }>();

const { t } = useI18n();
const statusKey = (status: string): string =>
    status === 'posted' ? 'bonuses.settlements.posted' : 'bonuses.settlements.calculated';
</script>

<template>
    <div class="bon-section">
        <h3 class="bon-section__title">{{ t('bonuses.settlements.title') }}</h3>
        <p v-if="!settlements.length" class="bon-muted">{{ t('bonuses.settlements.empty') }}</p>
        <template v-else>
            <ul class="bon-settlements">
                <li v-for="s in settlements" :key="s.uuid" class="bon-settlement">
                    <div>
                        <div class="bon-settlement__number">
                            {{ t('bonuses.settlements.number', { number: s.number }) }}
                        </div>
                        <div class="bon-muted">{{ formatPeriod(s.periodFrom, s.periodTo) }}</div>
                    </div>
                    <div class="bon-settlement__side">
                        <strong>{{ formatMinor(s.amount, currency) }}</strong>
                        <span
                            class="bon-badge"
                            :class="{ 'bon-badge--posted': s.status === 'posted' }"
                            >{{ t(statusKey(s.status)) }}</span
                        >
                    </div>
                </li>
            </ul>
            <p class="bon-muted">{{ t('bonuses.settlements.note') }}</p>
        </template>
    </div>
</template>
