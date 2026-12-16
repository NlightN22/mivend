<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { RebateAgreement, RebateProgress, RebateSettlement } from '../../api/rebate';
import { useAuthStore } from '../../stores/auth';
import { formatDate, formatMoney } from '../../i18n/format';
import type { CommitmentOption } from '../../utils/rebateCommitmentView';
import { REBATE_STATUS_VARIANT } from '../../utils/rebateView';
import PartnerNameLink from '../partners/PartnerNameLink.vue';
import PartnerRebateProgress from '../partners/PartnerRebateProgress.vue';
import PartnerRebateSettlements from '../partners/PartnerRebateSettlements.vue';
import RebateRewardTerms from './RebateRewardTerms.vue';
import RebateScopeSummary from './RebateScopeSummary.vue';

const props = defineProps<{
    agreement: RebateAgreement;
    progress: RebateProgress | null;
    settlements: RebateSettlement[];
    commitment: CommitmentOption | null;
}>();
const { t } = useI18n();
const auth = useAuthStore();
// The commitments offered are those of the agreement partner's own counterparties.
const partner = computed(() =>
    auth.hasPermission('ReadPartners') && props.commitment && props.agreement.partnerId
        ? { id: props.agreement.partnerId, name: props.commitment.counterparty }
        : null,
);
</script>

<template>
    <div class="rebate-view" data-testid="rebate-agreement-view">
        <MvStatusBadge :variant="REBATE_STATUS_VARIANT[agreement.status] ?? 'neutral'">{{
            t(`partners.rebate.status.${agreement.status}`)
        }}</MvStatusBadge>
        <p class="rebate-view__meta">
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
        <p v-if="agreement.goalAmount !== null" class="rebate-view__meta">
            {{
                t('rebatePages.agreement.goalAmount', {
                    amount: formatMoney(agreement.goalAmount, agreement.currency),
                })
            }}
        </p>
        <p v-else-if="agreement.goalCommitmentUuid" class="rebate-view__meta">
            {{ t('rebatePages.agreement.goalCommitment') }}
            <template v-if="commitment">
                № {{ commitment.number }} ·
                <PartnerNameLink :name="commitment.counterparty" :partner="partner" />
            </template>
        </p>
        <div class="rebate-view__scopes">
            <RebateScopeSummary
                :title="t('rebateTerms.scope.goods')"
                subject-type="product"
                owner-type="rebate-agreement"
                :owner-uuid="agreement.uuid"
                purpose="goods"
            />
            <RebateScopeSummary
                :title="t('rebateTerms.scope.counterparties')"
                subject-type="counterparty"
                owner-type="rebate-agreement"
                :owner-uuid="agreement.uuid"
                purpose="counterparties"
            />
        </div>
        <PartnerRebateProgress :agreement="agreement" :progress="progress" />
        <h3 class="rebate-view__sub">
            {{
                t(
                    agreement.assortment
                        ? 'rebateAssortment.title'
                        : agreement.growth
                          ? 'rebateGrowth.title'
                          : 'partners.rebate.scale.title',
                )
            }}
        </h3>
        <RebateRewardTerms
            :assortment="agreement.assortment"
            :growth="agreement.growth"
            :scale="agreement.scale"
            :currency="agreement.currency"
            :current-step="progress?.currentStep ?? null"
        />
        <h3 id="rebate-settlements" class="rebate-view__sub">
            {{ t('partners.rebate.settlements.title') }}
        </h3>
        <PartnerRebateSettlements :settlements="settlements" :currency="agreement.currency" />
    </div>
</template>

<style scoped>
.rebate-view__meta {
    margin: 8px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-view__scopes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px;
    margin: 12px 0;
}

.rebate-view__sub {
    margin: 16px 0 8px;
    font-size: 14px;
}
</style>
