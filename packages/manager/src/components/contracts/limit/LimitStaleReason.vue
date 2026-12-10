<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { toAlphaCurrency } from 'shared/src/currency-code';
import type { LimitChangeRequestView } from '../../../api/contractLimitChange';
import { staleReasonParts } from '../../../api/limitStaleReason';
import { formatDecimal } from '../contractFormat';

const props = defineProps<{ request: LimitChangeRequestView }>();
const { t, te } = useI18n();

const lines = computed<string[] | null>(() => {
    const parts = staleReasonParts(props.request);
    if (!parts || parts.some(p => !te(p.key))) return null;
    const currency = toAlphaCurrency(props.request.currency);
    return parts.map(p =>
        t(p.key, {
            name: p.name ?? '—',
            number: p.number ?? '—',
            excess:
                p.excess === null
                    ? '—'
                    : p.money
                      ? formatDecimal(String(p.excess), currency)
                      : String(p.excess),
        }),
    );
});
</script>

<template>
    <p class="reason" data-testid="limit-stale-reason">
        {{ t('contracts.limit.staleHint') }}
        <template v-if="lines">
            <span v-for="line in lines" :key="line" class="reason__line">{{ line }}</span>
        </template>
        <template v-else-if="request.statusReason">{{ request.statusReason }}</template>
    </p>
</template>

<style scoped>
.reason {
    margin: 4px 0 0;
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.reason__line {
    display: block;
}
</style>
