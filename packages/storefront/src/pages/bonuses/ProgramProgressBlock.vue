<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvProgressBar } from '@mivend/ui-kit';
import { formatKilograms } from '../../i18n/format';
import { formatMinor } from '../account/balanceFormat';
import { formatDay, formatRate } from './bonusView';
import BonusAssortment from './BonusAssortment.vue';
import ProgramAcceptance from './ProgramAcceptance.vue';
import type { BonusProgram } from './useProgramProgress';

defineProps<{
    programs: BonusProgram[];
    failed: boolean;
    accepting: string | null;
    acceptError: Record<string, string>;
    acceptedAt: Record<string, string>;
}>();
defineEmits<{ retry: []; accept: [program: BonusProgram] }>();

const { t, te } = useI18n();
const statusLabel = (code: string): string =>
    te(`bonuses.status.${code}`) ? t(`bonuses.status.${code}`) : code;
</script>

<template>
    <MvErrorState
        v-if="failed"
        class="prog"
        :title="t('bonuses.programs.loadError')"
        :retry-label="t('common.retry')"
        @retry="$emit('retry')"
    />
    <section v-else-if="programs.length" class="prog">
        <h2 class="prog__title">{{ t('bonuses.programs.title') }}</h2>
        <ul class="prog__list">
            <li v-for="p in programs" :key="p.uuid" class="prog__item">
                <div class="prog__head">
                    <strong>{{ t('bonuses.programs.program', { number: p.number }) }}</strong>
                    <span class="prog__muted">{{ statusLabel(p.status) }}</span>
                </div>
                <ProgramAcceptance
                    v-if="p.requiresAcceptance"
                    :program="p"
                    :accepted-at="acceptedAt[p.uuid] ?? null"
                    :busy="accepting === p.uuid"
                    :error="acceptError[p.uuid] ?? null"
                    @accept="$emit('accept', p)"
                />
                <p class="prog__deadline">
                    {{
                        p.started
                            ? t('bonuses.programs.deadline', { date: formatDay(p.deadline) })
                            : t('bonuses.programs.startsOn', { date: formatDay(p.periodFrom) })
                    }}
                </p>
                <p v-if="p.limitAmount != null" class="prog__muted">
                    {{ t('bonuses.terms.limit') }}: {{ formatMinor(p.limitAmount, p.currency) }}
                </p>
                <template v-if="p.assortment">
                    <BonusAssortment
                        :assortment="p.assortment"
                        :progress="p.progress?.assortment ?? null"
                    />
                    <p v-if="!p.progress && p.started" class="prog__muted">
                        {{ t('bonuses.progress.unknown') }}
                    </p>
                </template>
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
                <p v-else-if="p.started" class="prog__muted">
                    {{ t('bonuses.progress.unknown') }}
                </p>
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
