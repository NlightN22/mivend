<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import { useRebateSettlementCard } from '../../composables/useRebateSettlementCard';
import { formatDate, formatKilograms, formatMoney } from '../../i18n/format';
import { outboxReason } from '../../components/exchange-health/outboxSkipReason';
import { REBATE_TRANSFER_VARIANT } from '../../utils/rebateView';
import { REBATE_KIND_VARIANT } from '../../utils/rebateRegisterView';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import RebateRecipient from '../../components/commercial-terms/RebateRecipient.vue';
import RelatedDocuments from '../../components/commercial-terms/RelatedDocuments.vue';
import RebateSettlementLines from '../../components/commercial-terms/RebateSettlementLines.vue';
import RebateSettlementReview from '../../components/commercial-terms/RebateSettlementReview.vue';
import { useAuthStore } from '../../stores/auth';

const { t, te } = useI18n();
const route = useRoute();
const auth = useAuthStore();
const canReview = computed(() => auth.hasPermission('ReviewRebateSettlement'));
const { card, loading, failed, reload } = useRebateSettlementCard(
    computed(() => String(route.params.uuid)),
);
const statusName = (code: string): string =>
    te(`rebatePages.settlement.statusNames.${code}`)
        ? t(`rebatePages.settlement.statusNames.${code}`)
        : code;
</script>

<template>
    <CommercialTermsShell
        term="rebateSettlement"
        :title="card ? t('rebatePages.settlement.title', { number: card.number }) : ''"
    >
        <MvSkeleton v-if="loading && !card" />
        <MvErrorState
            v-else-if="failed"
            :retry-label="t('common.retry')"
            :title="t('partners.rebate.loadFailedTitle')"
            :message="t('partners.rebate.loadFailedMessage')"
            @retry="reload"
        />
        <MvNotice v-else-if="!card" variant="warning">{{
            t('rebatePages.settlement.notFound')
        }}</MvNotice>
        <div v-else class="rebate-settlement" data-testid="rebate-settlement-card">
            <RelatedDocuments
                :documents="{
                    partner: { id: card.partnerId, name: card.partnerName },
                    agreement:
                        card.sourceKind === 'agreement'
                            ? { uuid: card.sourceUuid, number: card.sourceNumber }
                            : null,
                    program:
                        card.sourceKind === 'program'
                            ? { uuid: card.sourceUuid, number: card.sourceNumber }
                            : null,
                    erp:
                        card.erpId || card.erpTransferStatus !== 'not_sent'
                            ? { status: card.erpTransferStatus, id: card.erpId }
                            : null,
                }"
            />
            <p class="rebate-settlement__meta">
                {{ t('rebatePages.settlement.period') }}: {{ formatDate(card.periodFrom) }} –
                {{ formatDate(card.periodTo) }} ·
                {{
                    t(
                        card.sourceKind === 'program'
                            ? 'rebatePages.settlement.programVersion'
                            : 'rebatePages.settlement.version',
                        { version: card.sourceVersion },
                    )
                }}
                ·
                {{ t('rebatePages.settlement.status') }}: {{ statusName(card.status) }}
                ·
                <MvStatusBadge
                    :variant="
                        REBATE_KIND_VARIANT[card.kind as keyof typeof REBATE_KIND_VARIANT] ??
                        'neutral'
                    "
                    data-testid="rebate-settlement-kind"
                    >{{ t(`rebatePages.settlement.kinds.${card.kind}`) }}</MvStatusBadge
                >
            </p>
            <p v-if="card.linkedSettlementUuid" class="rebate-settlement__meta">
                {{ t('rebatePages.settlement.linked') }}:
                <RouterLink
                    :to="`/commercial-terms/rebate-settlements/${card.linkedSettlementUuid}`"
                    data-testid="rebate-linked-settlement"
                    >{{ card.linkedSettlementNumber ?? card.linkedSettlementUuid }}</RouterLink
                >
            </p>
            <RebateRecipient :partner-id="card.partnerId" :recipient="card.recipient" />
            <h2 class="rebate-settlement__sub">{{ t('rebatePages.settlement.totals') }}</h2>
            <dl class="rebate-settlement__totals">
                <dt>{{ t('rebatePages.settlement.factBase') }}</dt>
                <dd>{{ formatMoney(card.factBase, card.currency) }}</dd>
                <template v-if="card.volumeKg != null">
                    <dt>{{ t('rebateVolume.settlement') }}</dt>
                    <dd data-testid="rebate-settlement-volume">
                        {{ formatKilograms(card.volumeKg) }}
                    </dd>
                </template>
                <dd
                    v-if="card.unweighedAmount"
                    class="rebate-settlement__wide"
                    data-testid="rebate-settlement-unweighed"
                >
                    {{
                        t('rebateVolume.unweighed', {
                            amount: formatMoney(card.unweighedAmount, card.currency),
                        })
                    }}
                </dd>
                <dt>{{ t('rebatePages.settlement.rate') }}</dt>
                <dd>{{ card.ratePercent }}%</dd>
                <dt>{{ t('rebatePages.settlement.settledBefore') }}</dt>
                <dd>{{ formatMoney(card.settledBefore, card.currency) }}</dd>
                <template v-if="card.adjustmentAmount !== 0">
                    <dt>{{ t('rebatePages.settlement.calculated') }}</dt>
                    <dd>{{ formatMoney(card.calculatedAmount, card.currency) }}</dd>
                    <dt>{{ t('rebatePages.settlement.adjustment') }}</dt>
                    <dd>{{ formatMoney(card.adjustmentAmount, card.currency) }}</dd>
                </template>
                <dt>{{ t('rebatePages.settlement.amount') }}</dt>
                <dd>
                    <b>{{ formatMoney(card.amount, card.currency) }}</b>
                </dd>
            </dl>
            <RebateSettlementLines
                v-if="card.lineCount > 0"
                :uuid="card.uuid"
                :currency="card.currency"
            />
            <RebateSettlementReview :card="card" :can-review="canReview" @changed="reload" />
            <h2 class="rebate-settlement__sub">{{ t('rebatePages.settlement.erpTitle') }}</h2>
            <MvStatusBadge
                :variant="REBATE_TRANSFER_VARIANT[card.erpTransferStatus] ?? 'neutral'"
                >{{ t(`partners.rebate.transfer.${card.erpTransferStatus}`) }}</MvStatusBadge
            >
            <p v-if="card.erpId" class="rebate-settlement__meta">
                {{ t('rebatePages.settlement.erpId') }}: {{ card.erpId }}
            </p>
            <p v-if="card.erpTransferNote" class="rebate-settlement__meta">
                {{ t('rebatePages.settlement.erpNote') }}: {{ card.erpTransferNote }}
            </p>
            <MvNotice
                v-if="card.outboxSkipReason"
                variant="warning"
                data-testid="rebate-outbox-skip"
                class="rebate-settlement__meta"
            >
                {{ t('rebatePages.settlement.notSentReason') }}:
                {{ outboxReason(card.outboxSkipReason, t) }}
            </MvNotice>
        </div>
    </CommercialTermsShell>
</template>

<style scoped>
.rebate-settlement__meta {
    margin: 8px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-settlement__sub {
    margin: 16px 0 8px;
    font-size: 16px;
}

.rebate-settlement__totals {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 24px;
    margin: 0;
}

.rebate-settlement__totals dd {
    margin: 0;
}

.rebate-settlement__totals .rebate-settlement__wide {
    grid-column: 1 / -1;
}
</style>
