<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvErrorState,
    MvNotice,
    MvPanel,
    MvProgressBar,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { formatDate, formatDateTime, formatMoney } from '../../i18n/format';
import { usePartnerRebate } from '../../composables/usePartnerRebate';
import { REBATE_STATUS_VARIANT, rebateProgressView } from '../../utils/rebateView';
import PartnerRebateActions from './PartnerRebateActions.vue';
import PartnerRebateScale from './PartnerRebateScale.vue';
import PartnerRebateSettlements from './PartnerRebateSettlements.vue';

const props = defineProps<{ partnerUuid: string; canManage: boolean }>();
const { t } = useI18n();
const { card, loading, failed, reload } = usePartnerRebate(toRef(props, 'partnerUuid'));
const agreement = computed(() => card.value.current);
const progress = computed(() =>
    card.value.progress && agreement.value
        ? rebateProgressView(card.value.progress, agreement.value.scale)
        : null,
);
</script>

<template>
    <MvSkeleton v-if="loading && !agreement" />
    <MvErrorState
        v-else-if="failed"
        :retry-label="t('common.retry')"
        :title="t('partners.rebate.loadFailedTitle')"
        :message="t('partners.rebate.loadFailedMessage')"
        @retry="reload"
    />
    <MvPanel v-else data-testid="partner-rebate">
        <h2 class="partner-rebate__title">{{ t('partners.rebate.title') }}</h2>
        <PartnerRebateActions
            v-if="canManage"
            :partner-uuid="partnerUuid"
            :agreement="agreement"
            @changed="reload"
        />
        <p v-if="!agreement" class="partner-rebate__empty" data-testid="partner-rebate-empty">
            {{ t('partners.rebate.none') }}
        </p>
        <template v-else>
            <div class="partner-rebate__head">
                <span class="partner-rebate__number">№ {{ agreement.number }}</span>
                <MvStatusBadge
                    :variant="REBATE_STATUS_VARIANT[agreement.status] ?? 'neutral'"
                    data-testid="partner-rebate-status"
                    >{{ t(`partners.rebate.status.${agreement.status}`) }}</MvStatusBadge
                >
            </div>
            <p class="partner-rebate__terms">
                {{
                    t('partners.rebate.terms', {
                        from: formatDate(agreement.periodFrom),
                        to: formatDate(agreement.periodTo),
                        interval: t(`partners.rebate.interval.${agreement.settlementInterval}`),
                        metric: t(`partners.rebate.metric.${agreement.metric}`),
                    })
                }}
                <template v-if="agreement.limitAmount !== null">
                    ·
                    {{
                        t('partners.rebate.limit', {
                            amount: formatMoney(agreement.limitAmount, agreement.currency),
                        })
                    }}
                </template>
            </p>
            <div v-if="progress && card.progress" class="partner-rebate__progress">
                <div class="partner-rebate__rate" data-testid="partner-rebate-rate">
                    {{ t('partners.rebate.rate', { rate: progress.ratePercent }) }}
                    <span v-if="progress.stepLabel.current" class="partner-rebate__step">{{
                        t('partners.rebate.step', progress.stepLabel)
                    }}</span>
                </div>
                <MvProgressBar
                    v-if="progress.barPercent !== null"
                    :value="progress.barPercent"
                    :max="100"
                    :label="
                        t('partners.rebate.toNext', {
                            missing: formatMoney(progress.next?.missing ?? 0, agreement.currency),
                            rate: progress.next?.ratePercent ?? 0,
                        })
                    "
                />
                <p v-else class="partner-rebate__meta" data-testid="partner-rebate-top-step">
                    {{ t('partners.rebate.topStep') }}
                </p>
                <p class="partner-rebate__meta">
                    {{
                        t('partners.rebate.base', {
                            amount: formatMoney(card.progress.factBase, agreement.currency),
                        })
                    }}
                    ·
                    {{
                        t('partners.rebate.dataDate', {
                            date: formatDateTime(card.progress.dataDate),
                        })
                    }}
                </p>
                <p v-if="progress.goalPercent !== null" class="partner-rebate__meta">
                    {{ t('partners.rebate.goal', { percent: progress.goalPercent }) }}
                </p>
            </div>
            <MvNotice v-else-if="agreement.status !== 'ended'" variant="info">{{
                t('partners.rebate.noProgress')
            }}</MvNotice>
            <h3 class="partner-rebate__sub">{{ t('partners.rebate.scale.title') }}</h3>
            <PartnerRebateScale
                :scale="agreement.scale"
                :currency="agreement.currency"
                :current-step="card.progress?.currentStep ?? null"
            />
            <h3 class="partner-rebate__sub">{{ t('partners.rebate.settlements.title') }}</h3>
            <PartnerRebateSettlements
                :settlements="card.settlements"
                :currency="agreement.currency"
            />
            <p v-if="card.agreements.length > 1" class="partner-rebate__meta">
                {{ t('partners.rebate.others', { n: card.agreements.length - 1 }) }}
            </p>
        </template>
    </MvPanel>
</template>

<style scoped>
.partner-rebate__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-rebate__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.partner-rebate__number {
    font-weight: 600;
}

.partner-rebate__terms,
.partner-rebate__meta,
.partner-rebate__empty {
    margin: 8px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.partner-rebate__progress {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 12px 0;
}

.partner-rebate__rate {
    font-size: 20px;
    font-weight: 600;
}

.partner-rebate__step {
    margin-left: 8px;
    font-size: 13px;
    font-weight: 400;
    color: var(--app-text-grey);
}

.partner-rebate__sub {
    margin: 16px 0 8px;
    font-size: 14px;
}
</style>
