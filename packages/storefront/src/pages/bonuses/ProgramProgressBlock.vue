<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvProgressBar } from '@mivend/ui-kit';
import { formatKilograms } from '../../i18n/format';
import { formatMinor } from '../account/balanceFormat';
import { formatDay, formatRate, ladderOf } from './bonusView';
import BonusAssortment from './BonusAssortment.vue';
import BonusGrowth from './BonusGrowth.vue';
import BonusLadder from './BonusLadder.vue';
import BonusSettlements from './BonusSettlements.vue';
import ProgramAcceptance from './ProgramAcceptance.vue';
import ProgramRejoin from './ProgramRejoin.vue';
import type { BonusProgram } from './useProgramProgress';

const props = defineProps<{
    programs: BonusProgram[];
    failed: boolean;
    accepting: string | null;
    acceptError: Record<string, string>;
    acceptedAt: Record<string, string>;
    // The bonuses page: every participation with its steps, settlements and application.
    detailed?: boolean;
    applying?: string | null;
    applyError?: Record<string, string>;
}>();
defineEmits<{
    retry: [];
    accept: [program: BonusProgram];
    apply: [program: BonusProgram, comment: string];
}>();
const shown = computed(() =>
    props.detailed
        ? props.programs
        : props.programs.filter(p => p.participation === 'joined' && p.status !== 'ended'),
);

const { t, te } = useI18n();
const statusLabel = (code: string): string =>
    te(`bonuses.status.${code}`) ? t(`bonuses.status.${code}`) : code;
const badge = (p: BonusProgram): string =>
    p.participation === 'joined'
        ? statusLabel(p.status)
        : t(`bonuses.participation.status.${p.participation}`);
</script>

<template>
    <MvErrorState
        v-if="failed"
        class="prog"
        :title="t('bonuses.programs.loadError')"
        :retry-label="t('common.retry')"
        @retry="$emit('retry')"
    />
    <section v-else-if="shown.length" class="prog">
        <h2 class="prog__title">{{ t('bonuses.programs.title') }}</h2>
        <ul class="prog__list">
            <li v-for="p in shown" :key="p.uuid" class="prog__item">
                <div class="prog__head">
                    <strong>{{ t('bonuses.programs.program', { number: p.number }) }}</strong>
                    <span class="bon-badge">{{ badge(p) }}</span>
                </div>
                <ProgramRejoin
                    v-if="detailed && p.participation !== 'joined'"
                    :program="p"
                    :busy="applying === p.uuid"
                    :error="applyError?.[p.uuid] ?? null"
                    @apply="comment => $emit('apply', p, comment)"
                />
                <ProgramAcceptance
                    v-if="p.requiresAcceptance && p.participation === 'joined'"
                    :program="p"
                    :accepted-at="acceptedAt[p.uuid] ?? null"
                    :busy="accepting === p.uuid"
                    :error="acceptError[p.uuid] ?? null"
                    @accept="$emit('accept', p)"
                />
                <p
                    v-if="p.participation === 'joined' && p.status !== 'ended'"
                    class="prog__deadline"
                >
                    {{
                        p.started
                            ? t('bonuses.programs.deadline', { date: formatDay(p.deadline) })
                            : t('bonuses.programs.startsOn', { date: formatDay(p.periodFrom) })
                    }}
                </p>
                <p v-if="p.limitAmount != null" class="prog__muted">
                    {{ t('bonuses.terms.limit') }}: {{ formatMinor(p.limitAmount, p.currency) }}
                </p>
                <template v-if="p.assortment && p.participation === 'joined'">
                    <BonusAssortment
                        :assortment="p.assortment"
                        :progress="p.progress?.assortment ?? null"
                    />
                    <p v-if="!p.progress && p.started" class="prog__muted">
                        {{ t('bonuses.progress.unknown') }}
                    </p>
                </template>
                <BonusGrowth
                    v-else-if="p.growth"
                    :terms-only="p.participation !== 'joined'"
                    :card="{
                        agreement: { growth: p.growth, scale: p.scale, currency: p.currency },
                        progress: p.progress,
                    }"
                />
                <template v-else-if="p.progress">
                    <p class="prog__line">
                        {{
                            p.goalAmount != null
                                ? t('bonuses.progress.purchasesOfGoal', {
                                      fact: formatMinor(p.progress.factAmount, p.currency),
                                      goal: formatMinor(p.goalAmount, p.currency),
                                  })
                                : t('bonuses.progress.purchases', {
                                      fact: formatMinor(p.progress.factAmount, p.currency),
                                  })
                        }}
                    </p>
                    <p v-if="p.progress.volumeKg != null" class="prog__line">
                        {{
                            t('bonuses.progress.shipped', {
                                volume: formatKilograms(p.progress.volumeKg),
                            })
                        }}
                    </p>
                    <p v-if="p.progress.unweighedAmount" class="prog__muted">
                        {{
                            t('bonuses.progress.unweighed', {
                                amount: formatMinor(p.progress.unweighedAmount, p.currency),
                            })
                        }}
                    </p>
                    <MvProgressBar
                        v-if="p.progress.goalPercent != null"
                        :value="p.progress.goalPercent"
                        :max="100"
                        :label="
                            t('bonuses.progress.goalPercent', { percent: p.progress.goalPercent })
                        "
                    />
                    <p class="prog__muted">
                        {{
                            p.progress.missingToNext != null
                                ? t('bonuses.programs.toNext', {
                                      amount:
                                          p.progress.volumeKg == null
                                              ? formatMinor(p.progress.missingToNext, p.currency)
                                              : formatKilograms(p.progress.missingToNext),
                                      rate: formatRate(p.progress.nextRatePercent ?? 0),
                                  })
                                : t('bonuses.progress.top')
                        }}
                    </p>
                    <p class="prog__muted">
                        {{
                            t('bonuses.programs.rateAsOf', {
                                rate: formatRate(p.progress.ratePercent),
                                date: formatDay(p.progress.dataDate),
                            })
                        }}
                    </p>
                </template>
                <p v-else-if="p.started && p.participation === 'joined'" class="prog__muted">
                    {{ t('bonuses.progress.unknown') }}
                </p>
                <BonusLadder
                    v-if="detailed && !p.assortment && !p.growth"
                    class="prog__ladder"
                    :steps="ladderOf(p.scale, p.progress ?? null)"
                    :currency="p.currency"
                    :metric="p.metric"
                />
                <BonusSettlements
                    v-if="detailed && p.settlements.length"
                    :settlements="p.settlements"
                    :currency="p.currency"
                />
            </li>
        </ul>
    </section>
</template>

<style scoped>
.prog {
    margin-bottom: 22px;
}
.prog__title {
    margin: 0 0 10px;
    font-size: 18px;
    font-weight: 900;
    letter-spacing: -0.03em;
}
.prog__list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 14px;
    margin: 0;
    padding: 0;
    list-style: none;
}
.prog__item {
    min-width: 0;
    padding: 16px 20px;
    border-radius: 20px;
    background: var(--app-surface);
    border: 1px solid var(--app-nav-border-strong);
}
.prog__head {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
}
.prog__deadline,
.prog__line {
    margin: 8px 0;
    font-weight: 700;
    color: var(--app-nav-text-strong);
}
.prog__ladder {
    margin-top: 14px;
}
.prog__muted {
    margin: 6px 0 0;
    color: var(--app-nav-label);
    font-size: 13px;
}
@media (max-width: 640px) {
    .prog__list {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
