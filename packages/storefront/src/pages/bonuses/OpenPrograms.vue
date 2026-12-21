<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatMinor } from '../account/balanceFormat';
import ProgramApplyButton from './ProgramApplyButton.vue';
import BonusAssortment from './BonusAssortment.vue';
import BonusGrowth from './BonusGrowth.vue';
import BonusLadder from './BonusLadder.vue';
import { formatPeriod, ladderOf } from './bonusView';
import type { OpenProgram } from './useOpenPrograms';

defineProps<{
    programs: OpenProgram[];
    applying: string | null;
    applyError: Record<string, string>;
}>();
defineEmits<{ apply: [program: OpenProgram, comment: string] }>();
const { t } = useI18n();
</script>

<template>
    <section v-if="programs.length" class="open" data-testid="open-programs">
        <h2 class="open__title">{{ t('bonuses.open.title') }}</h2>
        <ul class="open__list">
            <li v-for="p in programs" :key="p.uuid" class="bon-card">
                <strong>{{ t('bonuses.programs.program', { number: p.number }) }}</strong>
                <div class="bon-muted">{{ formatPeriod(p.periodFrom, p.periodTo) }}</div>
                <p v-if="p.goalAmount != null" class="bon-muted">
                    {{ t('bonuses.terms.goal') }}: {{ formatMinor(p.goalAmount, p.currency) }}
                </p>
                <p v-if="p.limitAmount != null" class="bon-muted">
                    {{ t('bonuses.terms.limit') }}: {{ formatMinor(p.limitAmount, p.currency) }}
                </p>
                <BonusAssortment v-if="p.assortment" :assortment="p.assortment" :progress="null" />
                <BonusGrowth
                    v-else-if="p.growth"
                    terms-only
                    :card="{
                        agreement: { growth: p.growth, scale: p.scale, currency: p.currency },
                    }"
                />
                <BonusLadder
                    v-else
                    :steps="ladderOf(p.scale, null)"
                    :currency="p.currency"
                    :metric="p.metric"
                />
                <p v-if="!p.canApply" class="bon-muted">{{ t('bonuses.open.viaManager') }}</p>
                <ProgramApplyButton
                    :label="t('bonuses.open.apply')"
                    :confirm-text="t('bonuses.open.confirmText', { number: p.number })"
                    :show="p.canApply"
                    :busy="applying === p.uuid"
                    :error="applyError[p.uuid] ?? null"
                    @apply="comment => $emit('apply', p, comment)"
                />
            </li>
        </ul>
    </section>
</template>

<style scoped>
.open {
    margin-top: 22px;
}
.open__title {
    margin: 0;
    font-size: 18px;
    font-weight: 900;
    letter-spacing: -0.03em;
}
.open__list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 14px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}
</style>
