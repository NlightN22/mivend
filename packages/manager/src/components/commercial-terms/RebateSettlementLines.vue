<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvPagination, MvSkeleton } from '@mivend/ui-kit';
import { formatDate, formatMoney } from '../../i18n/format';
import {
    SETTLEMENT_LINES_PAGE_SIZE,
    useRebateSettlementLines,
} from '../../composables/useRebateSettlementLines';

const props = defineProps<{ uuid: string; currency: string }>();
const { t } = useI18n();
const { lines, total, page, loading, failed, reload } = useRebateSettlementLines(
    toRef(props, 'uuid'),
);
</script>

<template>
    <section class="rebate-lines" data-testid="rebate-settlement-lines">
        <h2 class="rebate-lines__title">
            {{ t('rebatePages.settlement.lines.title') }} ({{ total }})
        </h2>
        <MvErrorState
            v-if="failed"
            :retry-label="t('common.retry')"
            :title="t('rebatePages.settlement.lines.failed')"
            :message="t('partners.rebate.loadFailedMessage')"
            @retry="reload"
        />
        <MvSkeleton v-else-if="loading && !lines.length" />
        <p v-else-if="!lines.length" class="rebate-lines__none">
            {{ t('rebatePages.settlement.lines.none') }}
        </p>
        <div v-else class="rebate-lines__scroll">
            <table class="rebate-lines__table">
                <thead>
                    <tr>
                        <th>{{ t('rebatePages.settlement.lines.document') }}</th>
                        <th>{{ t('rebatePages.settlement.lines.item') }}</th>
                        <th class="rebate-lines__num">
                            {{ t('rebatePages.settlement.lines.quantity') }}
                        </th>
                        <th class="rebate-lines__num">
                            {{ t('rebatePages.settlement.lines.base') }}
                        </th>
                        <th class="rebate-lines__num">
                            {{ t('rebatePages.settlement.lines.rebate') }}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="line in lines" :key="`${line.documentId}:${line.productErpId}`">
                        <td>
                            {{ t(`rebatePages.settlement.lines.${line.documentType}`) }}
                            {{ line.documentNumber ?? '' }} · {{ formatDate(line.documentDate) }}
                            <div v-if="line.baseDocumentId" class="rebate-lines__sub">
                                {{
                                    t('rebatePages.settlement.lines.returnOf', {
                                        number: line.baseDocumentId,
                                    })
                                }}
                            </div>
                        </td>
                        <td>
                            {{ line.productName ?? line.productErpId }}
                            <div v-if="line.productSku" class="rebate-lines__sub">
                                {{ line.productSku }}
                            </div>
                        </td>
                        <td class="rebate-lines__num">{{ line.quantity ?? '—' }}</td>
                        <td class="rebate-lines__num">
                            {{ formatMoney(line.baseAmount, currency) }}
                        </td>
                        <td class="rebate-lines__num">
                            {{ formatMoney(line.rebateAmount, currency) }}
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <MvPagination
            v-if="total > SETTLEMENT_LINES_PAGE_SIZE"
            v-model:page="page"
            :page-size="SETTLEMENT_LINES_PAGE_SIZE"
            :total="total"
        />
    </section>
</template>

<style scoped>
.rebate-lines__title {
    margin: 16px 0 8px;
    font-size: 16px;
}

.rebate-lines__none,
.rebate-lines__sub {
    font-size: 12px;
    color: var(--app-text-grey);
}

.rebate-lines__scroll {
    overflow-x: auto;
}

.rebate-lines__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
}

.rebate-lines__table th,
.rebate-lines__table td {
    padding: 6px 10px;
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid var(--app-border);
}

.rebate-lines__table .rebate-lines__num {
    text-align: right;
    white-space: nowrap;
}
</style>
