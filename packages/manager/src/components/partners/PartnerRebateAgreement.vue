<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { formatDate, formatMoney } from '../../i18n/format';
import type { PartnerRebateAgreement } from '../../api/partnerRebateCard';
import { growthPending } from '../../utils/partnerRebateCard';
import { REBATE_STATUS_VARIANT } from '../../utils/rebateView';
import { rebateAgreementLink } from '../../utils/relatedDocuments';
import PartnerRebateActions from './PartnerRebateActions.vue';
import PartnerRebateProgress from './PartnerRebateProgress.vue';
import RebateRewardTerms from '../commercial-terms/RebateRewardTerms.vue';

const props = defineProps<{
    item: PartnerRebateAgreement;
    partnerUuid: string;
    partnerId: string;
    canManage: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const agreement = computed(() => props.item.agreement);
const forecast = computed(() =>
    props.item.progress && !growthPending(props.item.progress)
        ? (props.item.forecastAmount ?? null)
        : null,
);
</script>

<template>
    <article class="rebate-agreement" data-testid="partner-rebate-agreement">
        <div class="rebate-agreement__head">
            <RouterLink class="rebate-agreement__number" :to="rebateAgreementLink(agreement.uuid)"
                >№ {{ agreement.number }}</RouterLink
            >
            <MvStatusBadge
                :variant="REBATE_STATUS_VARIANT[agreement.status] ?? 'neutral'"
                data-testid="partner-rebate-status"
                >{{ t(`partners.rebate.status.${agreement.status}`) }}</MvStatusBadge
            >
        </div>
        <p class="rebate-agreement__terms">
            {{
                t('partners.rebate.terms', {
                    from: formatDate(agreement.periodFrom),
                    to: formatDate(agreement.periodTo),
                    interval: t(`partners.rebate.interval.${agreement.settlementInterval}`),
                    metric: t(`partners.rebate.metric.${agreement.metric}`),
                })
            }}
            <template v-if="agreement.limitAmount != null">
                ·
                {{
                    t('partners.rebate.limit', {
                        amount: formatMoney(agreement.limitAmount, agreement.currency),
                    })
                }}
            </template>
        </p>
        <PartnerRebateActions
            v-if="canManage"
            :partner-uuid="partnerUuid"
            :partner-id="partnerId"
            :agreement="agreement"
            @changed="emit('changed')"
        />
        <PartnerRebateProgress :agreement="agreement" :progress="item.progress ?? null" />
        <p
            v-if="forecast !== null"
            class="rebate-agreement__amount"
            data-testid="partner-rebate-forecast"
        >
            {{
                t(
                    agreement.growth
                        ? 'partners.rebate.amounts.growthNow'
                        : 'partners.rebate.amounts.forecast',
                    {
                        amount: formatMoney(forecast, agreement.currency),
                    },
                )
            }}
        </p>
        <p class="rebate-agreement__amount" data-testid="partner-rebate-confirmed">
            {{
                t('partners.rebate.amounts.confirmed', {
                    amount: formatMoney(item.confirmedAmount, agreement.currency),
                })
            }}
        </p>
        <RebateRewardTerms
            :assortment="agreement.assortment"
            :growth="agreement.growth"
            :commitment-terms="agreement.commitmentTerms"
            :scale="agreement.scale"
            :metric="agreement.metric"
            :scale-method="agreement.scaleMethod"
            :currency="agreement.currency"
            :current-step="item.progress?.currentStep ?? null"
        />
    </article>
</template>

<style scoped>
.rebate-agreement {
    padding: 12px 0;
    border-bottom: 1px solid var(--el-border-color);
}

.rebate-agreement__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.rebate-agreement__number {
    font-weight: 600;
}

.rebate-agreement__terms {
    margin: 8px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-agreement__amount {
    margin: 4px 0;
    font-size: 14px;
}
</style>
