<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { toAlphaCurrency } from 'shared/src/currency-code';
import { partnerStaleParts } from '../../../api/partnerCreditRules';
import type { PartnerCreditRequestsState } from '../../../composables/usePartnerCreditRequests';
import { formatDateTime } from '../../../i18n/format';
import { formatDecimal } from '../../contracts/contractFormat';
import LimitRequestStatus from '../../contracts/limit/LimitRequestStatus.vue';

const props = defineProps<{ state: PartnerCreditRequestsState }>();
const { t, te } = useI18n();

type Row = PartnerCreditRequestsState['items']['value'][number];

// Figures are null without the credit right: the figure line is then left out, never shown as zero.
function figureLines(r: Row): string[] {
    const currency = toAlphaCurrency(r.currency);
    const lines: string[] = [];
    if (r.currentAmount !== r.requestedAmount && (r.currentAmount ?? r.requestedAmount) !== null) {
        lines.push(
            t('partners.credit.change.figure.limit', {
                from: r.currentAmount === null ? '—' : formatDecimal(r.currentAmount, currency),
                to: r.requestedAmount === null ? '—' : formatDecimal(r.requestedAmount, currency),
            }),
        );
    }
    if (r.currentTermDays !== r.requestedTermDays) {
        lines.push(
            t('partners.credit.change.figure.days', {
                from: r.currentTermDays ?? '—',
                to: r.requestedTermDays ?? '—',
            }),
        );
    }
    return lines;
}
function staleLines(r: Row): string[] | null {
    const parts = partnerStaleParts(r);
    if (!parts || parts.some(p => !te(p.key))) return null;
    const currency = toAlphaCurrency(r.currency);
    return parts.map(p =>
        t(p.key, {
            number: p.contractNumber ?? '—',
            excess:
                p.excess === null
                    ? '—'
                    : p.money
                      ? formatDecimal(String(p.excess), currency)
                      : String(p.excess),
        }),
    );
}
const items = computed(() => props.state.items.value);
</script>

<template>
    <MvPanel
        :title="t('partners.credit.change.requestsTitle')"
        data-testid="partner-credit-requests"
    >
        <MvSkeleton v-if="state.loading.value" height="60px" />
        <div v-else-if="state.failed.value" class="requests__muted">
            {{ t('partners.credit.change.requestsFailed') }}
            <MvButton size="sm" variant="secondary" @click="state.reload()">{{
                t('common.retry')
            }}</MvButton>
        </div>
        <p v-else-if="!items.length" class="requests__muted">
            {{ t('partners.credit.change.requestsEmpty') }}
        </p>
        <ol v-else class="requests">
            <li v-for="r in items" :key="r.id" :data-testid="`partner-credit-request-${r.number}`">
                <div class="requests__head">
                    <strong>{{
                        t('partners.credit.change.requestNumber', { number: r.number })
                    }}</strong>
                    <LimitRequestStatus :status="r.status" />
                    <span class="requests__muted">{{ formatDateTime(r.createdAt) }}</span>
                    <span v-if="r.decidedAt" class="requests__muted">{{
                        t('partners.credit.change.decided', { date: formatDateTime(r.decidedAt) })
                    }}</span>
                </div>
                <p v-if="r.status === 'stale'" class="requests__reason">
                    {{ t('partners.credit.change.staleHint') }}
                    <template v-if="staleLines(r)">
                        <span v-for="line in staleLines(r)" :key="line" class="requests__line">{{
                            line
                        }}</span>
                    </template>
                    <template v-else-if="r.statusReason">{{ r.statusReason }}</template>
                </p>
                <p v-else-if="r.statusReason" class="requests__reason">{{ r.statusReason }}</p>
                <ul v-if="figureLines(r).length" class="requests__figures">
                    <li v-for="line in figureLines(r)" :key="line">{{ line }}</li>
                </ul>
            </li>
        </ol>
    </MvPanel>
</template>

<style scoped>
.requests {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.requests > li {
    padding-inline-start: 14px;
    border-inline-start: 3px solid var(--el-border-color);
}

.requests__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
}

.requests__muted,
.requests__reason {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.requests__reason {
    margin-top: 4px;
}

.requests__line {
    display: block;
}

.requests__figures {
    margin: 6px 0 0;
    padding-inline-start: 18px;
    font-size: 14px;
}
</style>
