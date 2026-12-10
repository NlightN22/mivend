<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import type { ContractLimitRequestsState } from '../../../composables/useContractLimitRequests';
import { formatDateTime } from '../../../i18n/format';
import LimitRequestFigures from './LimitRequestFigures.vue';
import LimitRequestStatus from './LimitRequestStatus.vue';

defineProps<{ state: ContractLimitRequestsState }>();
const { t } = useI18n();
</script>

<template>
    <MvPanel :title="t('contracts.limit.requestsTitle')">
        <MvSkeleton v-if="state.loading.value" height="60px" />
        <div v-else-if="state.failed.value" class="requests__muted">
            {{ t('contracts.limit.requestsFailed') }}
            <MvButton size="sm" variant="secondary" @click="state.reload()">{{
                t('contracts.card.retry')
            }}</MvButton>
        </div>
        <p v-else-if="!state.items.value.length" class="requests__muted">
            {{ t('contracts.limit.requestsEmpty') }}
        </p>
        <ol v-else class="requests">
            <li
                v-for="r in state.items.value"
                :key="r.id"
                :data-testid="`limit-request-${r.number}`"
            >
                <div class="requests__head">
                    <strong>{{ t('contracts.limit.requestNumber', { number: r.number }) }}</strong>
                    <LimitRequestStatus :status="r.status" />
                    <span class="requests__muted">{{ formatDateTime(r.createdAt) }}</span>
                    <span v-if="r.decidedAt" class="requests__muted">{{
                        t('contracts.limit.decided', { date: formatDateTime(r.decidedAt) })
                    }}</span>
                </div>
                <p v-if="r.status === 'stale'" class="requests__reason">
                    {{ t('contracts.limit.staleHint') }}
                    <template v-if="r.statusReason">{{ r.statusReason }}</template>
                </p>
                <p v-else-if="r.statusReason" class="requests__reason">{{ r.statusReason }}</p>
                <LimitRequestFigures :request="r" />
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

.requests li {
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
</style>
