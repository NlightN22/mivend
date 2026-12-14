<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { formatDate, formatMoney } from '../../i18n/format';
import type { RebateSettlement } from '../../api/rebate';
import { REBATE_TRANSFER_VARIANT } from '../../utils/rebateView';
import { rebateAgreementLink, rebateSettlementLink } from '../../utils/relatedDocuments';

// Rows of one agreement take its currency; rows of a partner name the agreement of each.
const props = defineProps<{
    settlements: Array<
        Pick<
            RebateSettlement,
            | 'uuid'
            | 'number'
            | 'periodFrom'
            | 'periodTo'
            | 'ratePercent'
            | 'amount'
            | 'erpTransferStatus'
        > & { agreementUuid?: string }
    >;
    currency?: string;
    agreements?: Record<string, { number: string; currency: string }>;
}>();
const agreementOf = (uuid?: string) => props.agreements?.[uuid ?? ''];
const { t } = useI18n();
const transferLabel = (key: string): string => t(`partners.rebate.transfer.${key}`);
</script>

<template>
    <p v-if="settlements.length === 0" class="rebate-settlements__empty">
        {{ t('partners.rebate.noSettlements') }}
    </p>
    <div v-else class="rebate-settlements" data-testid="partner-rebate-settlements">
        <table>
            <thead>
                <tr>
                    <th>{{ t('partners.rebate.settlements.number') }}</th>
                    <th v-if="agreements">{{ t('partners.rebate.history.agreement') }}</th>
                    <th>{{ t('partners.rebate.settlements.period') }}</th>
                    <th>{{ t('partners.rebate.settlements.rate') }}</th>
                    <th>{{ t('partners.rebate.settlements.amount') }}</th>
                    <th>{{ t('partners.rebate.settlements.transfer') }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="s in settlements" :key="s.uuid">
                    <td>
                        <RouterLink :to="rebateSettlementLink(s.uuid)">{{ s.number }}</RouterLink>
                    </td>
                    <td v-if="agreements">
                        <RouterLink
                            v-if="s.agreementUuid"
                            :to="rebateAgreementLink(s.agreementUuid)"
                            >{{ agreementOf(s.agreementUuid)?.number }}</RouterLink
                        >
                    </td>
                    <td>{{ formatDate(s.periodFrom) }} – {{ formatDate(s.periodTo) }}</td>
                    <td>{{ s.ratePercent }}%</td>
                    <td>
                        {{
                            formatMoney(
                                s.amount,
                                agreementOf(s.agreementUuid)?.currency ?? currency ?? '',
                            )
                        }}
                    </td>
                    <td>
                        <MvStatusBadge
                            :variant="REBATE_TRANSFER_VARIANT[s.erpTransferStatus] ?? 'neutral'"
                            >{{ transferLabel(s.erpTransferStatus) }}</MvStatusBadge
                        >
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<style scoped>
.rebate-settlements {
    overflow-x: auto;
}

.rebate-settlements table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
}

.rebate-settlements th,
.rebate-settlements td {
    padding: 6px 12px 6px 0;
    text-align: left;
    white-space: nowrap;
}

.rebate-settlements th {
    font-weight: 500;
    color: var(--app-text-grey);
}

.rebate-settlements__empty {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
