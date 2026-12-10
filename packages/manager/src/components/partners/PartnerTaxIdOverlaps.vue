<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPagination, MvPanel } from '@mivend/ui-kit';
import { usePartnerTaxIdOverlaps } from '../../composables/usePartnerTaxIdOverlaps';

const { t } = useI18n();
const overlaps = usePartnerTaxIdOverlaps();
</script>

<template>
    <MvNotice v-if="overlaps.failed.value" variant="warning">{{
        t('partners.taxIdOverlaps.loadFailed')
    }}</MvNotice>
    <MvPanel v-else-if="overlaps.totalItems.value > 0" class="tax-overlaps">
        <h2 class="tax-overlaps__title">
            {{ t('partners.taxIdOverlaps.title') }} ({{ overlaps.totalItems.value }})
        </h2>
        <p class="tax-overlaps__meta">{{ t('partners.taxIdOverlaps.hint') }}</p>
        <ul class="tax-overlaps__list">
            <li v-for="o in overlaps.items.value" :key="o.taxId" class="tax-overlaps__row">
                <strong>{{ t('partners.taxIdOverlaps.taxId', { taxId: o.taxId }) }}</strong>
                <span class="tax-overlaps__meta">
                    {{
                        t('partners.taxIdOverlaps.summary', {
                            partners: o.partnerCount,
                            n: o.counterpartyCount,
                        })
                    }}
                </span>
                <span class="tax-overlaps__partners">
                    <RouterLink v-for="p in o.partners" :key="p.id" :to="`/partners/${p.id}`">{{
                        `${p.number} ${p.name}`
                    }}</RouterLink>
                </span>
            </li>
        </ul>
        <MvPagination
            v-if="overlaps.totalItems.value > overlaps.pageSize"
            v-model:page="overlaps.page.value"
            :page-size="overlaps.pageSize"
            :total="overlaps.totalItems.value"
        />
    </MvPanel>
</template>

<style scoped>
.tax-overlaps {
    margin-bottom: 14px;
}

.tax-overlaps__title {
    margin: 0 0 4px;
    font-size: 16px;
}

.tax-overlaps__meta {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0;
}

.tax-overlaps__list {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
}

.tax-overlaps__row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: baseline;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.tax-overlaps__partners {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin-left: auto;
}
</style>
