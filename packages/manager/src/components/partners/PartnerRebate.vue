<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvPanel, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import { formatDate, formatMoney } from '../../i18n/format';
import { usePartnerRebate } from '../../composables/usePartnerRebate';
import { REBATE_STATUS_VARIANT } from '../../utils/rebateView';
import { rebateAgreementLink } from '../../utils/relatedDocuments';
import PartnerRebateProgress from './PartnerRebateProgress.vue';
import PartnerRebateActions from './PartnerRebateActions.vue';
import PartnerRebateScale from './PartnerRebateScale.vue';
import PartnerRebateSettlements from './PartnerRebateSettlements.vue';

const props = defineProps<{ partnerUuid: string; partnerId: string; canManage: boolean }>();
const { t } = useI18n();
const { card, loading, failed, reload } = usePartnerRebate(toRef(props, 'partnerUuid'));
const agreement = computed(() => card.value.current);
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
            :partner-id="partnerId"
            :agreement="agreement"
            @changed="reload"
        />
        <p v-if="!agreement" class="partner-rebate__empty" data-testid="partner-rebate-empty">
            {{ t('partners.rebate.none') }}
        </p>
        <template v-else>
            <div class="partner-rebate__head">
                <RouterLink class="partner-rebate__number" :to="rebateAgreementLink(agreement.uuid)"
                    >№ {{ agreement.number }}</RouterLink
                >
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
            <PartnerRebateProgress :agreement="agreement" :progress="card.progress" />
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

.partner-rebate__sub {
    margin: 16px 0 8px;
    font-size: 14px;
}
</style>
