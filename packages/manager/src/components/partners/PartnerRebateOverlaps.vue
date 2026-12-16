<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { loadPartnerOverlaps, type RebateOverlapRow } from '../../api/rebateOverlap';
import { formatMoney } from '../../i18n/format';

const props = defineProps<{ partnerUuid: string }>();
const { t } = useI18n();
const rows = ref<RebateOverlapRow[]>([]);
onMounted(async () => {
    try {
        rows.value = await loadPartnerOverlaps(props.partnerUuid);
    } catch (e) {
        console.warn('[partners] rebate overlaps failed to load:', e);
    }
});
</script>

<template>
    <div v-if="rows.length > 0" data-testid="partner-rebate-overlaps">
        <h3 class="rebate-overlaps__sub">{{ t('partners.rebate.overlap.section') }}</h3>
        <article v-for="row in rows" :key="row.uuid" class="rebate-overlaps__item">
            <div class="rebate-overlaps__head">
                <strong>№ {{ row.number }}</strong>
                <MvStatusBadge :variant="row.status === 'approved' ? 'success' : 'neutral'">{{
                    t(`partners.rebate.overlap.status.${row.status}`)
                }}</MvStatusBadge>
            </div>
            <p class="rebate-overlaps__meta">
                {{ t(`partners.rebate.overlap.mode.${row.mode}`)
                }}<template v-if="row.capPercent != null">
                    ·
                    {{
                        t('partners.rebate.overlap.capShort', { percent: row.capPercent })
                    }}</template
                >
                ·
                {{
                    row.totalPayout == null
                        ? t('partners.rebate.overlap.totalUnknown')
                        : t('partners.rebate.overlap.total', {
                              amount: formatMoney(row.totalPayout, row.currency),
                          })
                }}
            </p>
            <p class="rebate-overlaps__meta">
                {{ row.documents.map(d => `№ ${d.number}`).join(', ') }}
            </p>
        </article>
    </div>
</template>

<style scoped>
.rebate-overlaps__sub {
    margin: 20px 0 8px;
    font-size: 14px;
}

.rebate-overlaps__item {
    padding: 8px 0;
    border-bottom: 1px solid var(--el-border-color);
}

.rebate-overlaps__head {
    display: flex;
    align-items: center;
    gap: 8px;
}

.rebate-overlaps__meta {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
