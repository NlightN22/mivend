<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { ProductTransferPreview } from '../../api/territoryProductTransfers';
import { formatDate } from '../../i18n/format';

defineProps<{ preview: ProductTransferPreview }>();
const { t, te, n } = useI18n();
const blocker = (code: string, count: number): string =>
    te(`territories.productTransfer.blockers.${code}`)
        ? t(`territories.productTransfer.blockers.${code}`, { n: n(count) })
        : code;
const shownOf = (shown: number, total: number): string =>
    t('territories.productTransfer.shownOf', { shown: n(shown), total: n(total) });
const conflictTotal = (preview: ProductTransferPreview): number =>
    preview.blockers.find(b => b.code === 'conflicts')?.count ?? 0;
const period = (from: string, to: string | null): string =>
    `${formatDate(from)} – ${to ? formatDate(to) : '…'}`;
</script>

<template>
    <section class="transfer-preview">
        <MvNotice variant="info">
            <p class="transfer-preview__line">
                {{
                    t('territories.effective.nextPeriod', {
                        date: formatDate(preview.effectiveDate),
                    })
                }}
            </p>
            <p class="transfer-preview__line">
                {{
                    t('territories.transfer.approval', {
                        head:
                            preview.receivingHeadName || `#${preview.receivingHeadAdministratorId}`,
                    })
                }}
            </p>
        </MvNotice>
        <dl class="transfer-preview__numbers">
            <div>
                <dt>{{ t('territories.productTransfer.products') }}</dt>
                <dd>{{ n(preview.productCount) }}</dd>
            </div>
            <div>
                <dt>{{ t('territories.productTransfer.fallback') }}</dt>
                <dd>{{ n(preview.customers.fallbackCount) }}</dd>
            </div>
            <div>
                <dt>{{ t('territories.productTransfer.moving') }}</dt>
                <dd>{{ n(preview.customers.movingCount) }}</dd>
            </div>
            <div>
                <dt>{{ t('territories.productTransfer.gaining') }}</dt>
                <dd>{{ n(preview.customers.gainingCount) }}</dd>
            </div>
        </dl>
        <MvNotice v-for="b in preview.blockers" :key="b.code" variant="error">{{
            blocker(b.code, b.count)
        }}</MvNotice>
        <ul v-if="preview.conflicts.length" class="transfer-preview__list">
            <li
                v-for="c in preview.conflicts"
                :key="`${c.counterpartyId}:${c.otherTerritoryId}:${c.from}`"
            >
                {{
                    t('territoryProduct.range.result.conflictRow', {
                        counterparty: c.counterpartyErpId,
                        territory: c.otherTerritoryName,
                        products: n(c.products),
                        period: period(c.from, c.to),
                    })
                }}
            </li>
        </ul>
        <p v-if="conflictTotal(preview) > preview.conflicts.length" class="transfer-preview__muted">
            {{ shownOf(preview.conflicts.length, conflictTotal(preview)) }}
        </p>
        <template v-if="preview.products.length">
            <h3 class="transfer-preview__title">{{ t('territories.productTransfer.moved') }}</h3>
            <ul class="transfer-preview__list">
                <li v-for="p in preview.products" :key="p.id">{{ p.name }}</li>
            </ul>
            <p
                v-if="preview.productCount > preview.products.length"
                class="transfer-preview__muted"
            >
                {{ shownOf(preview.products.length, preview.productCount) }}
            </p>
        </template>
        <template v-if="preview.customers.fallback.length">
            <h3 class="transfer-preview__title">
                {{ t('territories.productTransfer.fallbackList') }}
            </h3>
            <ul class="transfer-preview__list">
                <li v-for="c in preview.customers.fallback" :key="c.counterpartyId">
                    <RouterLink
                        class="transfer-preview__link"
                        :to="`/customers/${c.counterpartyId}`"
                        >{{ c.name }}</RouterLink
                    >
                    <span v-if="!c.hasPrimary" class="transfer-preview__warn">
                        — {{ t('territories.productTransfer.noPrimary') }}</span
                    >
                </li>
            </ul>
            <p
                v-if="preview.customers.fallbackCount > preview.customers.fallback.length"
                class="transfer-preview__muted"
            >
                {{ shownOf(preview.customers.fallback.length, preview.customers.fallbackCount) }}
            </p>
        </template>
    </section>
</template>

<style scoped>
.transfer-preview {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--app-surface);
}

.transfer-preview__line,
.transfer-preview__title,
.transfer-preview__muted {
    margin: 0;
}

.transfer-preview__title {
    font-size: 14px;
}

.transfer-preview__numbers {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 28px;
}

.transfer-preview__numbers dt,
.transfer-preview__muted {
    color: var(--app-text-grey);
    font-size: 12px;
}

.transfer-preview__numbers dd {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
}

.transfer-preview__list {
    margin: 0;
    padding-inline-start: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 14px;
}

.transfer-preview__link {
    color: var(--el-text-color-primary);
    font-weight: 600;
    text-decoration: none;
}

.transfer-preview__link:hover,
.transfer-preview__link:focus-visible {
    text-decoration: underline;
}

.transfer-preview__warn {
    color: var(--el-color-danger);
}
</style>
