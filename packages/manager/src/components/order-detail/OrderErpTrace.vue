<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, notify } from '@mivend/ui-kit';
import { formatDateTime } from '../../i18n/format';
import { dismissErpRestoredNote } from '../../api/orderErpTrace';
import type { OrderDetail } from '../../api/orderDetail';
import { useAuthStore } from '../../stores/auth';

type TraceEntry = OrderDetail['erpTrace'][number];

const { t } = useI18n();
const authStore = useAuthStore();
const props = defineProps<{ orderId: string; entries: TraceEntry[]; noteActive: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const canDismiss = computed(() => authStore.hasPermission('ConfirmOrder'));
const busy = ref(false);

async function dismiss(): Promise<void> {
    busy.value = true;
    try {
        await dismissErpRestoredNote(props.orderId);
        emit('changed');
    } catch (e) {
        notify(e instanceof Error ? e.message : t('orderDetail.erpTrace.dismissFailed'), 'error');
    } finally {
        busy.value = false;
    }
}

function facts(entry: TraceEntry): string {
    if (entry.kind !== 'cancelled')
        return t('orderDetail.erpTrace.restoredFacts', { status: entry.statusCode ?? '-' });
    return t('orderDetail.erpTrace.cancelledFacts', {
        status: entry.statusCode ?? '-',
        posted: t(
            entry.posted === null
                ? 'orderDetail.erpTrace.unknown'
                : entry.posted
                  ? 'orderDetail.erpTrace.yes'
                  : 'orderDetail.erpTrace.no',
        ),
        cancelled: entry.cancelledLines ?? 0,
        total: entry.totalLines ?? 0,
    });
}
</script>

<template>
    <MvPanel
        v-if="entries.length"
        :title="t('orderDetail.erpTrace.title')"
        data-testid="order-erp-trace"
    >
        <MvNotice v-if="noteActive" variant="warning" data-testid="order-erp-trace-note">
            <strong>{{ t('orderDetail.erpTrace.noteTitle') }}</strong>
            {{ t('orderDetail.erpTrace.noteText') }}
            <div class="erp-trace__dismiss">
                <MvButton
                    size="sm"
                    :disabled="!canDismiss || busy"
                    :loading="busy"
                    data-testid="order-erp-trace-dismiss"
                    @click="dismiss"
                >
                    {{ t('orderDetail.erpTrace.dismiss') }}
                </MvButton>
                <span v-if="!canDismiss" class="erp-trace__hint">{{
                    t('orderDetail.erpTrace.dismissNeedsRight')
                }}</span>
            </div>
        </MvNotice>
        <ol class="erp-trace__list">
            <li
                v-for="entry in entries"
                :key="entry.uuid"
                class="erp-trace__item"
                data-testid="order-erp-trace-entry"
            >
                <div class="erp-trace__title">
                    {{
                        t(
                            entry.kind === 'cancelled'
                                ? 'orderDetail.erpTrace.cancelled'
                                : 'orderDetail.erpTrace.restored',
                        )
                    }}
                </div>
                <div class="erp-trace__facts">{{ facts(entry) }}</div>
                <div class="erp-trace__date">{{ formatDateTime(entry.occurredAt) }}</div>
                <div v-if="entry.dismissedAt" class="erp-trace__date">
                    {{
                        t('orderDetail.erpTrace.dismissedBy', {
                            name: entry.dismissedByName ?? '-',
                            date: formatDateTime(entry.dismissedAt),
                        })
                    }}
                </div>
            </li>
        </ol>
    </MvPanel>
</template>

<style scoped>
.erp-trace__list {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: grid;
    gap: 12px;
}

.erp-trace__title {
    font-weight: 700;
}

.erp-trace__facts,
.erp-trace__date,
.erp-trace__hint {
    color: var(--app-text-grey);
    font-size: 12px;
    overflow-wrap: anywhere;
}

.erp-trace__dismiss {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
}
</style>
