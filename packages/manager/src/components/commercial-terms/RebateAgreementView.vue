<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { RebateAgreement, RebateProgress, RebateSettlement } from '../../api/rebate';
import { formatDate, formatMoney } from '../../i18n/format';
import { REBATE_STATUS_VARIANT } from '../../utils/rebateView';
import PartnerRebateProgress from '../partners/PartnerRebateProgress.vue';
import PartnerRebateSettlements from '../partners/PartnerRebateSettlements.vue';
import RebateRewardTerms from './RebateRewardTerms.vue';
import RebateScopeSummary from './RebateScopeSummary.vue';

defineProps<{
    agreement: RebateAgreement;
    progress: RebateProgress | null;
    settlements: RebateSettlement[];
}>();
const { t } = useI18n();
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
        <p
            v-if="agreement.goalPartnerCommitmentUuid && !agreement.commitmentTerms"
            class="rebate-view__meta"
        >
            {{
                t('rebatePages.agreement.goalCommitment', {
                    number: agreement.goalPartnerCommitmentNumber ?? '—',
                    amount:
                        agreement.goalSnapshotAmount === null
                            ? '—'
                            : formatMoney(agreement.goalSnapshotAmount, agreement.currency),
                })
            }}
        </p>
        <p v-else-if="agreement.goalAmount !== null" class="rebate-view__meta">
            {{
                t('rebatePages.agreement.goalAmount', {
                    amount: formatMoney(agreement.goalAmount, agreement.currency),
                })
            }}
        </p>
        <div v-if="!agreement.commitmentTerms" class="rebate-view__scopes">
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
                    agreement.commitmentTerms
                        ? 'rebateFulfilment.commitment'
                        : agreement.assortment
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
            :commitment-terms="agreement.commitmentTerms"
            :scale="agreement.scale"
            :metric="agreement.metric"
            :scale-method="agreement.scaleMethod"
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
