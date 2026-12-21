<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvProgressBar } from '@mivend/ui-kit';
import {
    formatDate,
    formatDateTime,
    formatKilograms,
    formatMoney,
    formatPercent,
} from '../../i18n/format';
import type { RebateAgreement, RebateProgress } from '../../api/rebate';
import { commitmentAmount } from '../../utils/rebateFulfilment';
import { rebateProgressView } from '../../utils/rebateView';
import { growthPending } from '../../utils/partnerRebateCard';

const props = defineProps<{
    agreement: Pick<RebateAgreement, 'scale' | 'currency' | 'status'>;
    // A program's progress carries no growth or commitment block.
    progress:
        | (Omit<RebateProgress, 'growth' | 'commitment'> & {
              growth?: RebateProgress['growth'];
              commitment?: RebateProgress['commitment'];
          })
        | null;
}>();
const { t } = useI18n();
const view = computed(() =>
    props.progress ? rebateProgressView(props.progress, props.agreement.scale) : null,
);
</script>

<template>
    <div v-if="view && progress" class="rebate-progress">
        <div
            v-if="!growthPending(progress) && !progress.commitment"
            class="rebate-progress__rate"
            data-testid="partner-rebate-rate"
        >
            {{ t('partners.rebate.rate', { rate: formatPercent(view.ratePercent) }) }}
            <span
                v-if="view.stepLabel.current && !progress.assortment"
                class="rebate-progress__step"
                >{{ t('partners.rebate.step', view.stepLabel) }}</span
            >
        </div>
        <template v-if="progress.commitment">
            <p class="rebate-progress__meta" data-testid="partner-rebate-fulfilment">
                {{ t(`rebateFulfilment.${progress.commitment.met ? 'met' : 'notMet'}`) }}
            </p>
            <MvProgressBar
                :value="Math.min(progress.commitment.percent, 100)"
                :max="100"
                :label="
                    t('rebateFulfilment.progress', {
                        achieved: commitmentAmount(
                            progress.commitment.kind,
                            progress.commitment.achieved,
                            agreement.currency,
                        ),
                        target: commitmentAmount(
                            progress.commitment.kind,
                            progress.commitment.target,
                            agreement.currency,
                        ),
                        percent: progress.commitment.percent,
                    })
                "
            />
        </template>
        <template v-else-if="progress.assortment">
            <p class="rebate-progress__meta" data-testid="partner-rebate-assortment">
                {{ t('rebateAssortment.progress', progress.assortment) }} ·
                {{ t(`rebateAssortment.${progress.assortment.met ? 'met' : 'notMet'}`) }}
            </p>
            <p v-if="progress.assortment.missing.length" class="rebate-progress__meta">
                {{ t('rebateAssortment.missing') }}:
                {{ progress.assortment.missing.map(item => item.name).join(', ') }}
            </p>
        </template>
        <template v-else-if="progress.growth">
            <p
                class="rebate-progress__meta"
                :data-testid="`partner-rebate-growth-${progress.growth.state}`"
            >
                {{
                    t(
                        `rebateGrowth.state.${progress.growth.state}`,
                        progress.growth.base
                            ? {
                                  base: formatMoney(
                                      progress.growth.base.effective,
                                      agreement.currency,
                                  ),
                                  from: formatDate(progress.growth.base.baseFrom),
                                  to: formatDate(progress.growth.base.baseTo),
                              }
                            : {},
                    )
                }}
            </p>
            <p v-if="progress.growth.growthPercent !== null" class="rebate-progress__meta">
                {{
                    t('rebateGrowth.growthSoFar', {
                        percent: formatPercent(progress.growth.growthPercent),
                    })
                }}
            </p>
        </template>
        <MvProgressBar
            v-else-if="view.barPercent !== null"
            :value="view.barPercent"
            :max="100"
            :label="
                t('partners.rebate.toNext', {
                    missing:
                        progress.volumeKg == null
                            ? formatMoney(view.next?.missing ?? 0, agreement.currency)
                            : formatKilograms(view.next?.missing ?? 0),
                    rate: formatPercent(view.next?.ratePercent ?? 0),
                })
            "
        />
        <p v-else class="rebate-progress__meta" data-testid="partner-rebate-top-step">
            {{ t('partners.rebate.topStep') }}
        </p>
        <p
            v-if="progress.volumeKg != null && !progress.commitment"
            class="rebate-progress__meta"
            data-testid="partner-rebate-volume"
        >
            {{ t('rebateVolume.shipped', { volume: formatKilograms(progress.volumeKg) }) }}
        </p>
        <p
            v-if="progress.unweighedAmount"
            class="rebate-progress__meta"
            data-testid="partner-rebate-unweighed"
        >
            {{
                t('rebateVolume.unweighed', {
                    amount: formatMoney(progress.unweighedAmount, agreement.currency),
                })
            }}
        </p>
        <p class="rebate-progress__meta">
            {{
                t('partners.rebate.base', {
                    amount: formatMoney(progress.factBase, agreement.currency),
                })
            }}
            ·
            {{ t('partners.rebate.dataDate', { date: formatDateTime(progress.dataDate) }) }}
        </p>
        <p v-if="view.goalPercent !== null" class="rebate-progress__meta">
            {{ t('partners.rebate.goal', { percent: view.goalPercent }) }}
        </p>
    </div>
    <MvNotice v-else-if="agreement.status !== 'ended'" variant="info">{{
        t('partners.rebate.noProgress')
    }}</MvNotice>
</template>

<style scoped>
.rebate-progress {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 12px 0;
}

.rebate-progress__rate {
    font-size: 20px;
    font-weight: 600;
}

.rebate-progress__step {
    margin-left: 8px;
    font-size: 13px;
    font-weight: 400;
    color: var(--app-text-grey);
}

.rebate-progress__meta {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
