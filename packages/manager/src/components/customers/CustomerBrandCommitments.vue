<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvPanel, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import { useBrandCommitments } from '../../composables/useBrandCommitments';
import { moneyTag } from '../../i18n/format';
import type { BrandCommitment } from '../../api/counterpartyBrandCommitments';
import { brandCommitmentView, formatBrandAmount } from '../../utils/brandCommitmentView';

const props = defineProps<{ counterpartyId: string }>();
const { t } = useI18n();
const { rows, loading, failed, reload } = useBrandCommitments(() => props.counterpartyId);

function subject(row: BrandCommitment): string {
    if (row.scope === 'brand')
        return row.brandName ?? row.brandManufacturerId ?? t('customers.brandCommitments.noBrand');
    if (row.scope === 'category')
        return t('customers.brandCommitments.category', { id: row.productCategoryId ?? '' });
    return t('customers.brandCommitments.wholeContract');
}

function figure(value: string, row: BrandCommitment): string {
    const text = formatBrandAmount(value, row.kind, row.currency, moneyTag());
    return row.kind === 'amount' ? text : `${text} ${t(`contracts.commitments.unit.${row.kind}`)}`;
}

const rowKey = (row: BrandCommitment): string =>
    [row.scope, row.brandManufacturerId, row.productCategoryId, row.kind, row.currency].join('|');
</script>

<template>
    <MvSkeleton v-if="loading && rows.length === 0" />
    <MvErrorState
        v-else-if="failed"
        :retry-label="t('common.retry')"
        :title="t('customers.brandCommitments.loadFailedTitle')"
        :message="t('customers.brandCommitments.loadFailedMessage')"
        @retry="reload"
    />
    <MvPanel v-else-if="rows.length > 0" class="brand-commitments" data-testid="brand-commitments">
        <h2 class="brand-commitments__title">{{ t('customers.brandCommitments.title') }}</h2>
        <div class="brand-commitments__scroll">
            <table class="brand-commitments__table">
                <thead>
                    <tr>
                        <th>{{ t('customers.brandCommitments.columns.brand') }}</th>
                        <th>{{ t('customers.brandCommitments.columns.target') }}</th>
                        <th>{{ t('customers.brandCommitments.columns.consumed') }}</th>
                        <th>{{ t('customers.brandCommitments.columns.remaining') }}</th>
                        <th>{{ t('customers.brandCommitments.columns.state') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in rows" :key="rowKey(row)" data-testid="brand-commitment-row">
                        <td>
                            {{ subject(row) }}
                            <span class="brand-commitments__hint">{{
                                t('customers.brandCommitments.commitments', { n: row.commitments })
                            }}</span>
                        </td>
                        <td>{{ figure(row.target, row) }}</td>
                        <td>{{ figure(row.consumed, row) }}</td>
                        <td>{{ figure(row.remaining, row) }}</td>
                        <td>
                            <MvStatusBadge :variant="brandCommitmentView(row).variant">{{
                                t(
                                    `contracts.commitments.fulfilment.state.${brandCommitmentView(row).key}`,
                                )
                            }}</MvStatusBadge>
                            <span
                                v-if="brandCommitmentView(row).percent !== null"
                                class="brand-commitments__hint"
                                >{{
                                    t('contracts.commitments.fulfilment.percent', {
                                        percent: brandCommitmentView(row).percent,
                                    })
                                }}</span
                            >
                            <span
                                v-if="row.hasLeftOut"
                                class="brand-commitments__hint"
                                data-testid="commitment-left-out"
                                >{{ t('contracts.commitments.leftOut.short') }}</span
                            >
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <p class="brand-commitments__hint">{{ t('customers.brandCommitments.note') }}</p>
    </MvPanel>
</template>

<style scoped>
.brand-commitments {
    margin-bottom: 16px;
}

.brand-commitments__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.brand-commitments__scroll {
    overflow-x: auto;
}

.brand-commitments__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
}

.brand-commitments__table th,
.brand-commitments__table td {
    padding: 8px 12px 8px 0;
    text-align: left;
    vertical-align: top;
}

.brand-commitments__hint {
    margin-left: 6px;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
