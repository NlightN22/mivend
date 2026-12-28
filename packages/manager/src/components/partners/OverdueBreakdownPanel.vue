<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvNotice, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import {
    fetchOverdueBreakdown,
    fetchOverdueDocuments,
    type OverdueBreakdown,
    type OverdueDocumentLine,
} from '../../api/overdueBreakdown';
import { formatDate, formatMoney } from '../../i18n/format';

const props = defineProps<{ counterpartyId: string }>();
const { t } = useI18n();
const breakdown = ref<OverdueBreakdown | null>(null);
const loading = ref(true);
const failed = ref(false);
const open = reactive(new Set<string>());
const docs = reactive(new Map<string, OverdueDocumentLine[] | 'loading' | 'failed'>());

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        breakdown.value = await fetchOverdueBreakdown(props.counterpartyId);
    } catch {
        failed.value = true;
    } finally {
        loading.value = false;
    }
}

async function toggle(contractId: string): Promise<void> {
    if (open.delete(contractId)) return;
    open.add(contractId);
    if (docs.get(contractId) && docs.get(contractId) !== 'failed') return;
    docs.set(contractId, 'loading');
    try {
        docs.set(contractId, await fetchOverdueDocuments(props.counterpartyId, contractId));
    } catch {
        docs.set(contractId, 'failed');
    }
}

onMounted(load);
</script>

<template>
    <div class="overdue-panel" data-testid="overdue-breakdown">
        <MvSkeleton v-if="loading" />
        <MvErrorState
            v-else-if="failed"
            :retry-label="t('common.retry')"
            :title="t('overdueBreakdown.failedTitle')"
            :message="t('overdueBreakdown.failedMessage')"
            @retry="load"
        />
        <MvNotice v-else-if="!breakdown" variant="info">{{
            t('overdueBreakdown.unavailable')
        }}</MvNotice>
        <template v-else>
            <p v-if="!breakdown.contracts.length" class="overdue-panel__muted">
                {{ t('overdueBreakdown.none') }}
            </p>
            <ul v-else class="overdue-panel__list">
                <li
                    v-for="c in breakdown.contracts"
                    :key="c.contractId ?? ''"
                    class="overdue-panel__item"
                    :data-testid="`overdue-contract-${c.contractId}`"
                >
                    <div class="overdue-panel__head">
                        <div class="overdue-panel__title">
                            <strong>{{ c.contractName ?? '—' }}</strong>
                            <span class="overdue-panel__muted">
                                {{
                                    c.termDays
                                        ? t('overdueBreakdown.term', { n: c.termDays })
                                        : t('overdueBreakdown.noTerm')
                                }}</span
                            >
                            <MvStatusBadge v-if="c.individualTerm" variant="info">{{
                                t('overdueBreakdown.individual')
                            }}</MvStatusBadge>
                        </div>
                        <strong class="overdue-panel__sum">{{
                            formatMoney(c.overdue, c.currency)
                        }}</strong>
                    </div>
                    <p class="overdue-panel__muted">
                        <template v-if="c.oldestDueDate">{{
                            t('overdueBreakdown.oldest', {
                                date: formatDate(c.oldestDueDate),
                                n: c.daysOverdue ?? 0,
                            })
                        }}</template>
                    </p>
                    <MvButton
                        variant="secondary"
                        size="sm"
                        native-type="button"
                        :aria-expanded="open.has(c.contractId ?? '')"
                        @click="toggle(c.contractId ?? '')"
                        >{{
                            open.has(c.contractId ?? '')
                                ? t('overdueBreakdown.hideDocuments')
                                : t('overdueBreakdown.showDocuments')
                        }}</MvButton
                    >
                    <template v-if="open.has(c.contractId ?? '')">
                        <MvSkeleton v-if="docs.get(c.contractId ?? '') === 'loading'" />
                        <MvNotice
                            v-else-if="docs.get(c.contractId ?? '') === 'failed'"
                            variant="warning"
                            >{{ t('overdueBreakdown.documentsFailed') }}</MvNotice
                        >
                        <table v-else class="overdue-panel__docs">
                            <thead>
                                <tr>
                                    <th>{{ t('overdueBreakdown.doc.number') }}</th>
                                    <th>{{ t('overdueBreakdown.doc.date') }}</th>
                                    <th>{{ t('overdueBreakdown.doc.due') }}</th>
                                    <th>{{ t('overdueBreakdown.doc.days') }}</th>
                                    <th>{{ t('overdueBreakdown.doc.open') }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr
                                    v-for="d in docs.get(
                                        c.contractId ?? '',
                                    ) as OverdueDocumentLine[]"
                                    :key="`${d.number}-${d.dueDate}`"
                                >
                                    <td :data-label="t('overdueBreakdown.doc.number')">
                                        {{ d.number }}
                                    </td>
                                    <td :data-label="t('overdueBreakdown.doc.date')">
                                        {{ formatDate(d.date) }}
                                    </td>
                                    <td :data-label="t('overdueBreakdown.doc.due')">
                                        {{ formatDate(d.dueDate) }}
                                    </td>
                                    <td :data-label="t('overdueBreakdown.doc.days')">
                                        {{ d.daysOverdue }}
                                    </td>
                                    <td :data-label="t('overdueBreakdown.doc.open')">
                                        {{ formatMoney(d.openAmount, d.currency) }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </template>
                </li>
            </ul>
            <p
                v-for="o in breakdown.overpaymentOtherContracts"
                :key="o.currency"
                class="overdue-panel__over"
                data-testid="overdue-overpayment"
            >
                {{ t('overdueBreakdown.overpayment', { sum: formatMoney(o.amount, o.currency) }) }}
            </p>
        </template>
    </div>
</template>

<style scoped>
.overdue-panel__list {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.overdue-panel__item {
    display: grid;
    gap: 6px;
    padding: 12px;
    border: 1px solid var(--app-border);
    border-radius: 8px;
}

.overdue-panel__head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: space-between;
}

.overdue-panel__title {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: center;
}

.overdue-panel__sum {
    white-space: nowrap;
}

.overdue-panel__muted,
.overdue-panel__over {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.overdue-panel__docs {
    width: 100%;
    font-size: 13px;
    border-collapse: collapse;
}

.overdue-panel__docs th,
.overdue-panel__docs td {
    padding: 4px 8px 4px 0;
    text-align: left;
}

@media (width <= 600px) {
    .overdue-panel__docs thead {
        display: none;
    }

    .overdue-panel__docs,
    .overdue-panel__docs tbody,
    .overdue-panel__docs tr,
    .overdue-panel__docs td {
        display: block;
    }

    .overdue-panel__docs tr {
        padding: 6px 0;
        border-top: 1px solid var(--app-border);
    }

    .overdue-panel__docs td {
        display: flex;
        gap: 8px;
        justify-content: space-between;
    }

    .overdue-panel__docs td::before {
        content: attr(data-label);
        color: var(--app-text-grey);
    }
}
</style>
