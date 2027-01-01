<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type {
    FailedIntegrationInboxEvent,
    FailedIntegrationInboxStreamSummary,
} from '../../api/integration-health';
import { activeTag, formatDateTime } from '../../i18n/format';
import { failureAgeDays, sortByLastAttempt, toSummaryRows } from '../../utils/inboxFailureView';

const props = defineProps<{
    events: FailedIntegrationInboxEvent[];
    summary: FailedIntegrationInboxStreamSummary[];
}>();
const { t } = useI18n();

const now = Date.now();
const rows = computed(() =>
    sortByLastAttempt(props.events)
        .slice(0, 5)
        .map(event => ({ ...event, ageDays: failureAgeDays(event.firstFailedAt, now) })),
);
const summaryRows = computed(() => toSummaryRows(props.summary, now));
const formatCount = (count: number): string => new Intl.NumberFormat(activeTag()).format(count);
</script>

<template>
    <ul class="integration-inbox-errors">
        <li v-if="!events.length" class="integration-inbox-errors__empty">
            {{ t('dashboardParts.inbox.empty') }}
        </li>
        <li v-if="summaryRows.length" class="integration-inbox-errors__summary">
            <ul class="integration-inbox-errors__summary-list">
                <li v-for="row in summaryRows" :key="row.stream" data-test="inbox-summary-row">
                    {{
                        row.oldestFailedAt
                            ? t('dashboardParts.inbox.summaryLine', {
                                  stream: row.stream,
                                  count: formatCount(row.failedCount),
                                  date: formatDateTime(row.oldestFailedAt),
                                  age: t('dashboardParts.inbox.age', { count: row.oldestAgeDays }),
                              })
                            : t('dashboardParts.inbox.summaryLineUnknown', {
                                  stream: row.stream,
                                  count: formatCount(row.failedCount),
                              })
                    }}
                </li>
            </ul>
        </li>
        <li v-for="event in rows" :key="event.id" class="integration-inbox-errors__item">
            <div class="integration-inbox-errors__main">
                <span class="integration-inbox-errors__stream"
                    >{{ event.stream }} · {{ event.entityId }}</span
                >
                <span class="integration-inbox-errors__error">{{
                    event.lastError ?? t('dashboardParts.inbox.noError')
                }}</span>
                <span class="integration-inbox-errors__dates">
                    {{ t('dashboardParts.inbox.firstFailed') }}:
                    {{
                        event.firstFailedAt
                            ? formatDateTime(event.firstFailedAt)
                            : t('dashboardParts.inbox.unknownDate')
                    }}
                    · {{ t('dashboardParts.inbox.lastAttempt') }}:
                    {{ formatDateTime(event.updatedAt) }}
                </span>
            </div>
            <div class="integration-inbox-errors__badges">
                <MvStatusBadge v-if="event.ageDays !== null" variant="warning">{{
                    t('dashboardParts.inbox.age', { count: event.ageDays })
                }}</MvStatusBadge>
                <MvStatusBadge variant="danger">{{
                    t('dashboardParts.inbox.attempts', { count: event.attempts }, event.attempts)
                }}</MvStatusBadge>
            </div>
        </li>
    </ul>
</template>

<style scoped>
.integration-inbox-errors {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.integration-inbox-errors__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 6px;
    font-size: 13px;
}

.integration-inbox-errors__main {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.integration-inbox-errors__stream {
    color: var(--el-text-color-primary);
    font-weight: 600;
}

.integration-inbox-errors__error {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.integration-inbox-errors__summary {
    padding: 10px 12px;
    border-radius: 6px;
    background: var(--el-fill-color-light);
    font-size: 13px;
    color: var(--el-text-color-primary);
}

.integration-inbox-errors__summary-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow-wrap: anywhere;
}

.integration-inbox-errors__dates {
    color: var(--el-text-color-secondary);
    font-size: 12px;
}

.integration-inbox-errors__badges {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
    flex-shrink: 0;
}

.integration-inbox-errors__empty {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    padding: 10px 12px;
}
</style>
